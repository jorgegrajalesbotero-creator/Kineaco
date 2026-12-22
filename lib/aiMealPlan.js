// Borrador de plan de comidas con IA: arma el pedido y revisa la respuesta.
// Lógica pura (sin red) para poder probarla. La llamada a la IA vive en app/api/ai/meal-plan.
import { ICBF_FOODS } from "@/lib/foodsIcbf";
import { PLAN_MEALS, foodAsItem, icbfFood, normalize, planDayTotals, sanitizePlan } from "@/lib/foods";

export const AI_MODEL = "claude-haiku-5-5";
export const AI_DAILY_LIMIT = 30; // borradores por coach al día
export const MIN_DAY_KCAL = 1200;

const DIETS = { todo: "come de todo", vegetariana: "vegetariana", vegana: "vegana", sin_cerdo: "no come cerdo", otra: "otra (ver notas)" };
const MEAL_NAMES = { desayuno: "Desayuno", almuerzo: "Almuerzo", cena: "Cena", snack: "Snacks" };
const clip = (s, n) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);

// Tabla del ICBF en texto compacto: código|nombre|kcal|P|G|C por 100 g.
export function foodCatalog() {
  return ICBF_FOODS.map((r) => `${r[0]}|${r[1]}|${r[2]}|${r[3]}|${r[4]}|${r[5]}`).join("\n");
}

// Datos del alumno que recibe la IA (sin nombre ni datos de contacto).
export function studentBrief({ targets, intake, goal }) {
  const t = targets || {};
  const i = intake || {};
  return [
    `Meta diaria: ${t.calories ?? "?"} kcal · proteína ${t.protein ?? "?"} g · carbohidratos ${t.carbs ?? "?"} g · grasas ${t.fat ?? "?"} g.`,
    goal ? `Objetivo: ${clip(goal, 40)}.` : "",
    `Alimentación: ${DIETS[i.diet_type] || "sin dato"}.`,
    i.meals_per_day ? `Comidas al día: ${i.meals_per_day}.` : "",
    i.food_dislikes ? `No come o no le gusta: ${clip(i.food_dislikes, 300)}.` : "",
    i.food_allergies ? `Alergias o intolerancias (NUNCA incluir): ${clip(i.food_allergies, 300)}.` : "",
    i.needs_nutritionist ? "Marcó una condición que requiere nutricionista: plan conservador y equilibrado, sin restricciones fuertes; lo revisará un nutricionista." : "",
  ].filter(Boolean).join("\n");
}

const optionAsText = (o) => `${o.title ? o.title + ": " : ""}${(o.items || []).map((it) => `${it.name}${it.grams ? ` ${it.grams} g` : ""}`).join(", ")}`;

// Planes del coach para otros alumnos: le muestran a la IA su estilo.
export function examplesText(plans = []) {
  return plans.slice(0, 3).map((p, n) => {
    const lines = PLAN_MEALS.filter((m) => p?.[m]?.length).map((m) => `${MEAL_NAMES[m]}: ${p[m].map(optionAsText).join(" | ")}`);
    return `Ejemplo ${n + 1}:\n${lines.join("\n")}`;
  }).join("\n\n");
}

export function systemPrompt({ coachRules }) {
  return [
    "Usted ayuda a un entrenador personal en Colombia a preparar un BORRADOR de guía de alimentación para un alumno adulto que entrena.",
    "No es nutricionista y no trata enfermedades. El entrenador revisará y aprobará el borrador antes de que el alumno lo vea.",
    "Reglas fijas:",
    "- Use SOLO alimentos del catálogo del ICBF que se le da, con su código y gramos de la porción.",
    "- Comida colombiana sencilla, fácil de conseguir y de preparar.",
    "- Respete el tipo de alimentación, lo que no come y, sobre todo, las alergias.",
    `- El total del día con la opción 1 de cada comida debe quedar cerca de la meta de calorías (±10 %) y nunca por debajo de ${MIN_DAY_KCAL} kcal.`,
    "- Reparta la proteína en todas las comidas.",
    "- Sin suplementos, medicamentos, ayunos largos ni dietas extremas.",
    "- Dé 2 opciones por comida (desayuno, almuerzo, cena y snacks). Si hace 5 o 6 comidas al día, ponga en snacks opciones para media mañana y media tarde.",
    "- En la nota, 2 o 3 consejos prácticos cortos, en «usted».",
    coachRules ? `Reglas del entrenador (síganse además de las anteriores):\n${clip(coachRules, 4000)}` : "",
  ].filter(Boolean).join("\n");
}

export function userPrompt({ brief, examples }) {
  return [
    "Datos del alumno:",
    brief,
    examples ? `\nPlanes que este entrenador ya hizo (imite su estilo):\n${examples}` : "",
    "\nCatálogo ICBF (código|nombre|kcal|proteína|grasa|carbohidratos por 100 g):",
    foodCatalog(),
    "\nArme el borrador y guárdelo con la herramienta guardar_borrador.",
  ].filter(Boolean).join("\n");
}

const optionSchema = {
  type: "object",
  properties: {
    title: { type: "string", description: "Nombre corto de la opción (opcional)" },
    items: {
      type: "array",
      items: {
        type: "object",
        properties: { code: { type: "string", description: "Código ICBF, ej. A009" }, grams: { type: "number" } },
        required: ["code", "grams"],
      },
    },
  },
  required: ["items"],
};

export const PLAN_TOOL = {
  name: "guardar_borrador",
  description: "Guarda el borrador del plan de comidas.",
  input_schema: {
    type: "object",
    properties: {
      note: { type: "string", description: "2 o 3 consejos prácticos, máximo 300 caracteres" },
      meals: {
        type: "object",
        properties: Object.fromEntries(PLAN_MEALS.map((m) => [m, { type: "array", items: optionSchema }])),
      },
    },
    required: ["meals"],
  },
};

// Palabras de las alergias para filtrar alimentos (ej. "maní, lactosa" → ["mani", "lactosa"]).
export function allergyWords(text) {
  return normalize(text).split(/[^a-z0-9ñ]+/).filter((w) => w.length >= 3);
}

// Convierte la respuesta de la IA en un plan con valores del ICBF (no los que diga la IA).
export function planFromAi(input, { allergies = "", targetKcal = null } = {}) {
  const byCode = new Map(ICBF_FOODS.map((r) => [r[0], r]));
  const banned = allergyWords(allergies);
  const warnings = [];
  const plan = {};
  let dropped = 0;
  let allergyHits = 0;
  for (const meal of PLAN_MEALS) {
    const opts = Array.isArray(input?.meals?.[meal]) ? input.meals[meal] : [];
    plan[meal] = opts.slice(0, 3).map((o) => ({
      title: clip(o?.title, 60),
      items: (Array.isArray(o?.items) ? o.items : []).slice(0, 15).map((it) => {
        const row = byCode.get(String(it?.code || "").trim().toUpperCase());
        const grams = Math.round(Number(it?.grams));
        if (!row || !(grams > 0 && grams <= 1000)) { dropped++; return null; }
        const name = normalize(row[1]);
        if (banned.some((w) => name.includes(w))) { allergyHits++; return null; }
        return foodAsItem(icbfFood(row), grams);
      }).filter(Boolean),
    }));
  }
  const clean = sanitizePlan(plan);
  const day = planDayTotals(clean);
  if (dropped) warnings.push(`Se quitaron ${dropped} alimentos que no estaban en la tabla del ICBF o tenían porciones raras.`);
  if (allergyHits) warnings.push(`Se quitaron ${allergyHits} alimentos que coinciden con sus alergias.`);
  if (day.kcal && day.kcal < MIN_DAY_KCAL) warnings.push(`El día da ${day.kcal} kcal, menos de ${MIN_DAY_KCAL}. Subí las porciones antes de guardar.`);
  else if (targetKcal && day.kcal && Math.abs(day.kcal - targetKcal) / targetKcal > 0.15) warnings.push(`El día da ${day.kcal} kcal y la meta es ${targetKcal}. Ajustá las porciones.`);
  if (!Object.keys(clean).length) warnings.push("La IA no devolvió un plan usable. Intentá de nuevo.");
  return { plan: clean, note: clip(input?.note, 300), warnings, day };
}
