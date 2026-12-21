// Buscador de alimentos y plan de comidas: lógica pura (sin Supabase ni red).
import { ICBF_FOODS } from "@/lib/foodsIcbf";

export const normalize = (s) =>
  String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();

const round1 = (v) => Math.round(v * 10) / 10;
const num = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

// Alimento del ICBF en el formato común: valores por 100 g.
export function icbfFood(row) {
  const [code, name, kcal, p, f, c, fib] = row;
  return { source: "icbf", id: code, name, per100: { kcal, protein: p, carbs: c, fat: f, fiber: fib } };
}

// Busca en la tabla del ICBF: todas las palabras deben aparecer; primero los que empiezan igual.
export function searchIcbf(query, limit = 25) {
  const words = normalize(query).split(" ").filter((w) => w.length > 0);
  if (!words.length || words.join("").length < 2) return [];
  const hits = [];
  for (const row of ICBF_FOODS) {
    const n = normalize(row[1]);
    if (!words.every((w) => n.includes(w))) continue;
    const score = (n.startsWith(words[0]) ? 0 : 10) + (n.split(/[ ,(]/)[0] === words[0] ? -5 : 0) + n.length / 100;
    hits.push({ row, score });
  }
  return hits.sort((a, b) => a.score - b.score).slice(0, limit).map((h) => icbfFood(h.row));
}

// Producto de Open Food Facts en el formato común. Devuelve null si no trae calorías.
export function offFood(product) {
  if (!product) return null;
  const n = product.nutriments || {};
  let kcal = num(n["energy-kcal_100g"]);
  if (kcal == null && num(n.energy_100g) != null) kcal = Math.round(num(n.energy_100g) / 4.184);
  if (kcal == null) return null;
  const name = String(product.product_name_es || product.product_name || "").trim();
  if (!name) return null;
  const brand = String(product.brands || "").split(",")[0].trim();
  return {
    source: "off",
    id: String(product.code || ""),
    name: brand && !normalize(name).includes(normalize(brand)) ? `${name} · ${brand}` : name,
    per100: { kcal: Math.round(kcal), protein: num(n.proteins_100g), carbs: num(n.carbohydrates_100g), fat: num(n.fat_100g), fiber: num(n.fiber_100g) },
    serving: num(product.serving_quantity) && num(product.serving_quantity) < 2000 ? num(product.serving_quantity) : null,
  };
}

// Código de barras: solo números, de 8 a 14 dígitos.
export const cleanBarcode = (s) => String(s || "").replace(/\D/g, "");
export const isBarcode = (s) => /^\d{8,14}$/.test(cleanBarcode(s));

// Calorías y macros de una porción en gramos.
export function portionMacros(food, grams) {
  const g = num(grams);
  if (!food?.per100 || !g || g <= 0) return null;
  const k = g / 100;
  const pv = (v) => (v == null ? null : round1(v * k));
  return { calories: Math.round(food.per100.kcal * k), protein_g: pv(food.per100.protein), carbs_g: pv(food.per100.carbs), fat_g: pv(food.per100.fat) };
}

// Porciones caseras aproximadas (no vienen del ICBF): ayudan a no pesar todo.
const UNIT_HINTS = [
  [/^huevo (cocido|frito|revuelto|tibio|entero)/, "1 huevo", 50],
  [/^clara de huevo/, "1 clara", 33],
  [/^arepa/, "1 arepa mediana", 80],
  [/^(pan blanco|pan frances|pan de sal|pan integral)/, "1 pan", 50],
  [/^pan tajado/, "1 tajada", 25],
  [/^(pan de queso|pandebono|almojabana|pan de yuca)/, "1 unidad", 60],
  [/^banano$/, "1 banano", 120],
  [/^(manzana|pera|naranja)$/, "1 unidad", 150],
  [/^mandarina$/, "1 unidad", 90],
  [/^(arroz blanco, cocido|pasta, cocida|pasta con huevo, cocida)/, "1 taza", 160],
  [/^(lenteja|frijol|garbanzo|arveja seca), cocid/, "1 taza", 180],
  [/^(leche|kumis|yogurt)/, "1 vaso", 240],
  [/^aceite/, "1 cucharada", 14],
  [/^(mantequilla|margarina|mantequilla de mani|mayonesa)/, "1 cucharada", 14],
  [/^(azucar|panela|miel)/, "1 cucharadita", 5],
  [/^aguacate/, "1/4 de aguacate", 50],
  [/^(queso campesino|queso costeno|cuajada|quesillo|queso mozzarella|queso doble crema)/, "1 tajada", 30],
  [/^(platano maduro, cocido|platano verde, cocido)/, "1/2 plátano", 100],
];

export function portionOptions(food) {
  const out = [{ label: "100 g", grams: 100 }];
  if (food?.serving) out.unshift({ label: `1 porción · ${food.serving} g`, grams: food.serving });
  if (food?.source === "icbf") {
    const n = normalize(food.name);
    const hint = UNIT_HINTS.find(([re]) => re.test(n));
    if (hint) out.unshift({ label: `${hint[1]} · ${hint[2]} g aprox.`, grams: hint[2] });
  }
  return out;
}

// ---------- Plan de comidas del coach ----------
export const PLAN_MEALS = ["desayuno", "almuerzo", "cena", "snack"];
export const MAX_OPTIONS = 3;
export const MAX_ITEMS = 15;

const clip = (s, n) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);
const clampN = (v, max) => {
  const x = num(v);
  return x == null || x < 0 ? null : Math.min(max, round1(x));
};

// Limpia el plan antes de guardarlo (límites y tipos).
export function sanitizePlan(plan) {
  const out = {};
  for (const meal of PLAN_MEALS) {
    const opts = Array.isArray(plan?.[meal]) ? plan[meal] : [];
    const clean = opts.slice(0, MAX_OPTIONS).map((o) => ({
      title: clip(o?.title, 60),
      items: (Array.isArray(o?.items) ? o.items : []).slice(0, MAX_ITEMS).map((it) => ({
        name: clip(it?.name, 80),
        grams: clampN(it?.grams, 5000),
        kcal: clampN(it?.kcal, 5000),
        p: clampN(it?.p, 500),
        c: clampN(it?.c, 1000),
        f: clampN(it?.f, 500),
      })).filter((it) => it.name),
    })).filter((o) => o.items.length || o.title);
    if (clean.length) out[meal] = clean;
  }
  return out;
}

export function optionTotals(option) {
  const t = { kcal: 0, p: 0, c: 0, f: 0 };
  for (const it of option?.items || []) for (const k of Object.keys(t)) t[k] += num(it[k]) || 0;
  return { kcal: Math.round(t.kcal), p: round1(t.p), c: round1(t.c), f: round1(t.f) };
}

// Total del día tomando la primera opción de cada comida.
export function planDayTotals(plan) {
  const t = { kcal: 0, p: 0, c: 0, f: 0 };
  for (const meal of PLAN_MEALS) {
    const o = plan?.[meal]?.[0];
    if (!o) continue;
    const ot = optionTotals(o);
    for (const k of Object.keys(t)) t[k] += ot[k];
  }
  return { kcal: Math.round(t.kcal), p: round1(t.p), c: round1(t.c), f: round1(t.f) };
}

const itemText = (it) => (it.grams ? `${it.name} (${Math.round(it.grams)} g)` : it.name);
export const optionText = (option) => clip(option?.title || (option?.items || []).map(itemText).join(", "), 200);

// Comida que se registra cuando el alumno toca «Lo comí».
export function optionAsMeal(option) {
  const t = optionTotals(option);
  const has = (k) => (option?.items || []).some((it) => num(it[k]) != null);
  return {
    description: optionText(option),
    calories: has("kcal") ? t.kcal : null,
    protein_g: has("p") ? t.p : null,
    carbs_g: has("c") ? t.c : null,
    fat_g: has("f") ? t.f : null,
  };
}

// Un alimento del buscador convertido en renglón del plan.
export function foodAsItem(food, grams) {
  const m = portionMacros(food, grams);
  if (!m) return null;
  return { name: clip(food.name, 80), grams: Math.round(Number(grams)), kcal: m.calories, p: m.protein_g, c: m.carbs_g, f: m.fat_g };
}
