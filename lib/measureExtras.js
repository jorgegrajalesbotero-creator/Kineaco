// Medidas: presión arterial, pulso en reposo, metas por medida y fotos para comparar fechas.
// - Presión: categorías de la American Heart Association (2017).
// - Pulso en reposo: 60–100 lpm normal (AHA); menos de 60 es común en personas entrenadas.
import { computeResults } from "@/lib/measurements";

const n = (v) => (v === "" || v == null || Number.isNaN(Number(v)) ? null : Number(v));

export function bpInfo(sys, dia) {
  const s = n(sys), d = n(dia);
  if (s == null || d == null) return null;
  if (s >= 180 || d >= 120) return { label: "Crisis hipertensiva: consulte ya", tone: "bad" };
  if (s >= 140 || d >= 90) return { label: "Hipertensión etapa 2", tone: "bad" };
  if (s >= 130 || d >= 80) return { label: "Hipertensión etapa 1", tone: "warn" };
  if (s >= 120) return { label: "Elevada", tone: "warn" };
  if (s < 90 || d < 60) return { label: "Baja", tone: "low" };
  return { label: "Normal", tone: "good" };
}

export function hrInfo(hr) {
  const v = n(hr);
  if (v == null) return null;
  if (v > 100) return { label: "Alto", tone: "warn" };
  if (v < 60) return { label: "Bajo (común si entrena)", tone: "good" };
  return { label: "Normal", tone: "good" };
}

// Medidas a las que se les puede poner meta. get(m, r) saca el valor de una medición (r = computeResults)
export const GOAL_FIELDS = [
  { key: "weight_kg", label: "Peso", unit: "kg", get: (m) => n(m.weight_kg) },
  { key: "body_fat", label: "% de grasa", unit: "%", get: (m, r) => r.bodyFat?.value ?? null },
  { key: "fat_kg", label: "Masa grasa", unit: "kg", get: (m, r) => r.fatKg ?? null },
  { key: "lean_kg", label: "Masa libre de grasa", unit: "kg", get: (m, r) => r.leanKg ?? null },
  { key: "waist_cm", label: "Cintura", unit: "cm", get: (m) => n(m.waist_cm) },
  { key: "abdomen_cm", label: "Abdomen", unit: "cm", get: (m) => n(m.abdomen_cm) },
  { key: "hip_cm", label: "Cadera", unit: "cm", get: (m) => n(m.hip_cm) },
  { key: "chest_cm", label: "Pecho", unit: "cm", get: (m) => n(m.chest_cm) },
  { key: "arm_flex", label: "Brazo contraído", unit: "cm", get: (m) => n(m.arm_flex_r_cm) ?? n(m.arm_flex_l_cm) },
  { key: "thigh", label: "Muslo", unit: "cm", get: (m) => n(m.thigh_r_cm) ?? n(m.thigh_l_cm) },
];
export const goalField = (key) => GOAL_FIELDS.find((f) => f.key === key) || null;

// Valor de una medida en una medición
export function fieldValue(key, m, fallbackSex = "mujer") {
  const f = goalField(key);
  if (!f || !m) return null;
  return f.get(m, computeResults({ ...m, sex: m.sex || fallbackSex }));
}

// Avance hacia la meta: desde el valor de partida hasta el objetivo (sube o baja según la meta)
export function goalProgress({ start, current, target }) {
  const s = n(start), c = n(current), t = n(target);
  if (c == null || t == null) return { pct: null, left: null, done: false };
  const down = s != null ? t < s : false;
  const done = s != null ? (down ? c <= t : c >= t) : c === t;
  const left = Math.round((t - c) * 10) / 10;
  if (s == null || s === t) return { pct: done ? 100 : null, left, done, down };
  const pct = Math.max(0, Math.min(100, Math.round(((s - c) / (s - t)) * 100)));
  return { pct: done ? 100 : pct, left, done, down };
}

// Sesión de fotos más cercana a una fecha (máximo `maxDays` de diferencia)
export function nearestPhotoSet(sets, date, maxDays = 14) {
  const t0 = new Date(`${date}T12:00:00`).getTime();
  let best = null, bestDiff = Infinity;
  (sets || []).forEach((s) => {
    const diff = Math.abs(new Date(`${s.taken_on}T12:00:00`).getTime() - t0) / 86400000;
    if (diff <= maxDays && diff < bestDiff && (s.progress_photos || []).length) { best = s; bestDiff = diff; }
  });
  return best;
}
