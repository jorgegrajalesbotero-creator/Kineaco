// Nutrición: metas de macros y agua, totales del día, semana y hábitos.
// Lógica pura (sin Supabase) para poder probarla.
import { localDateString } from "@/lib/dates";
import { tr } from "@/lib/i18n";

const num = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

// Metas del día. Lo que el coach haya puesto manda; lo demás se calcula:
// proteína 2 g/kg, grasas 25 % de las calorías y carbohidratos con lo que queda.
export function macroTargets({ calories, weightKg, protein, coach } = {}) {
  const c = coach || {};
  const kcal = num(c.calories) ?? num(calories);
  const kg = num(weightKg);
  const prot = num(c.protein_g) ?? num(protein) ?? (kg ? Math.round(kg * 2) : null);
  const fat = num(c.fat_g) ?? (kcal ? Math.round((kcal * 0.25) / 9) : null);
  let carbs = num(c.carbs_g);
  if (carbs == null && kcal) carbs = Math.max(0, Math.round((kcal - (prot || 0) * 4 - (fat || 0) * 9) / 4));
  return { calories: kcal, protein: prot, carbs, fat };
}

// Agua: 35 ml por kilo, redondeado a 250 ml (un vaso), entre 1,5 y 5 litros.
export const GLASS_ML = 250;
export function waterTarget(weightKg, coachMl) {
  const fixed = num(coachMl);
  if (fixed) return fixed;
  const kg = num(weightKg);
  if (!kg) return 2000;
  return Math.min(5000, Math.max(1500, Math.round((kg * 35) / GLASS_ML) * GLASS_ML));
}

// Totales de una lista de comidas. `has` dice si al menos una comida trae ese dato.
export function sumMacros(meals = []) {
  const out = { calories: 0, protein: 0, carbs: 0, fat: 0, has: { calories: false, protein: false, carbs: false, fat: false } };
  const keys = { calories: "calories", protein: "protein_g", carbs: "carbs_g", fat: "fat_g" };
  for (const m of meals) {
    for (const [k, col] of Object.entries(keys)) {
      const v = num(m?.[col]);
      if (v != null) { out[k] += v; out.has[k] = true; }
    }
  }
  for (const k of Object.keys(keys)) out[k] = Math.round(out[k]);
  return out;
}

// Porcentaje de avance (0 a 100) para las barras.
export function pctOf(value, target) {
  if (!target || !Number.isFinite(Number(value))) return 0;
  return Math.max(0, Math.min(100, Math.round((Number(value) / Number(target)) * 100)));
}

// Cómo quedó un día frente a la meta: sin registro, por debajo, en la meta o pasado.
export function dayStatus(kcal, target) {
  if (kcal == null || kcal <= 0) return "none";
  if (!target) return "ok";
  if (kcal > target * 1.1) return "over";
  if (kcal < target * 0.8) return "under";
  return "ok";
}

export function shiftDate(dateStr, days) {
  const d = new Date(dateStr + "T12:00:00");
  d.setDate(d.getDate() + days);
  return localDateString(d);
}

// Los últimos `days` días terminando en `endDate`, con las calorías de cada uno.
export function weekSeries(meals = [], endDate, days = 7) {
  const byDate = new Map();
  for (const m of meals) {
    const v = num(m?.calories);
    if (!m?.log_date) continue;
    const cur = byDate.get(m.log_date) || { kcal: 0, logged: false };
    cur.logged = true;
    if (v != null) cur.kcal += v;
    byDate.set(m.log_date, cur);
  }
  return Array.from({ length: days }, (_, i) => {
    const date = shiftDate(endDate, i - (days - 1));
    const d = byDate.get(date);
    return { date, kcal: d ? Math.round(d.kcal) : 0, logged: !!d };
  });
}

// ---------- Hábitos ----------
export const BASE_HABITS = [
  { id: "verduras", get label() { return tr("Comí verduras"); } },
  { id: "proteina", get label() { return tr("Proteína en cada comida"); } },
  { id: "sueno", get label() { return tr("Dormí 7 horas o más"); } },
  { id: "fruta", get label() { return tr("Comí fruta"); } },
  { id: "sin_alcohol", get label() { return tr("Sin alcohol"); } },
];

// Los hábitos propios del coach se guardan como "x:Texto".
export const CUSTOM_PREFIX = "x:";
export function customHabitId(text) {
  const clean = String(text || "").replace(/\s+/g, " ").trim().slice(0, 50);
  return clean ? CUSTOM_PREFIX + clean : null;
}

export function habitLabel(id) {
  if (typeof id !== "string") return "";
  if (id.startsWith(CUSTOM_PREFIX)) return id.slice(CUSTOM_PREFIX.length);
  return BASE_HABITS.find((h) => h.id === id)?.label ?? id;
}

// Hábitos que ve el alumno: los que eligió el coach o, si no eligió, los 5 de base.
export function habitList(coachHabits) {
  const ids = Array.isArray(coachHabits) ? coachHabits.filter((h) => typeof h === "string" && h) : null;
  const list = ids && ids.length ? [...new Set(ids)] : BASE_HABITS.map((h) => h.id);
  return list.map((id) => ({ id, label: habitLabel(id) }));
}

// Un día "cuenta" si cumplió al menos el 60 % de sus hábitos.
export function habitDayDone(doneCount, total) {
  if (!total) return false;
  return doneCount >= Math.ceil(total * 0.6);
}

// Racha: días seguidos cumplidos hasta hoy (si hoy aún no se cumple, cuenta desde ayer).
export function habitStreak(logs = [], habitIds = [], today) {
  const valid = new Set(habitIds);
  const perDay = new Map();
  for (const l of logs) {
    if (!valid.has(l?.habit)) continue;
    perDay.set(l.log_date, (perDay.get(l.log_date) || 0) + 1);
  }
  const ok = (d) => habitDayDone(perDay.get(d) || 0, valid.size);
  let day = ok(today) ? today : shiftDate(today, -1);
  let streak = 0;
  while (ok(day) && streak < 366) { streak++; day = shiftDate(day, -1); }
  return streak;
}

// Lo que se copia de una comida al repetirla o al usarla desde favoritos.
export function mealCopy(m) {
  return {
    description: String(m?.description || "").trim().slice(0, 200),
    calories: num(m?.calories),
    protein_g: num(m?.protein_g),
    carbs_g: num(m?.carbs_g),
    fat_g: num(m?.fat_g),
  };
}

// ¿Ya está en favoritos? (misma descripción, sin importar mayúsculas)
export function sameMeal(a, b) {
  const k = (s) => String(s || "").trim().toLowerCase();
  return k(a?.description) === k(b?.description);
}
