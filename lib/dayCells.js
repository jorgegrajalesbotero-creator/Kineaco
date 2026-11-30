// Valores de un ejercicio SOLO para un día (una rutina) del plan.
// Normalmente el peso, las series y las reps de la planeación son del ejercicio en todo el plan
// (si la sentadilla está el lunes y el jueves, comparten valores). Cuando el coach elige
// "solo este día", se guardan aquí y mandan sobre los del plan únicamente en esa rutina.
// Tabla: training_plan_day_cells (plan_id, routine_id, exercise_id, week_index, value, reps, sets).

const same = (a, b) => String(a) === String(b);

// Mapa del plan de la semana ({ [exerciseId]: { value, reps, sets, ... } }) con lo de este día encima
export function withDayCells(map, dayCells, routineId, week) {
  const rows = (dayCells || []).filter((c) => same(c.routine_id, routineId) && Number(c.week_index) === Number(week));
  if (!rows.length) return map || {};
  const out = { ...(map || {}) };
  rows.forEach((c) => {
    const id = String(c.exercise_id);
    const e = { value_type: "kg", value: null, reps: null, sets: null, ...(out[id] || {}) };
    if (c.value != null) e.value = Number(c.value);
    if (c.reps) e.reps = c.reps;
    if (c.sets != null) e.sets = Number(c.sets);
    e.dayOnly = true;
    out[id] = e;
  });
  return out;
}

// ¿Este ejercicio tiene valores propios en este día y semana?
export function hasDayValues(dayCells, routineId, exerciseId, week) {
  return (dayCells || []).some((c) => same(c.routine_id, routineId) && same(c.exercise_id, exerciseId) && Number(c.week_index) === Number(week));
}

// Filas a guardar para "solo este día": en las semanas elegidas cambia solo lo que se tocó
// y conserva lo demás que ya tuviera ese día. existing = filas actuales de ese día y ejercicio.
export function dayRowsToSave({ existing, planId, routineId, exerciseId, weeks, changed, kg, sets, reps }) {
  const byWeek = new Map((existing || []).map((c) => [Number(c.week_index), c]));
  return weeks.map((w) => {
    const old = byWeek.get(w) || {};
    return {
      plan_id: planId, routine_id: routineId, exercise_id: exerciseId, week_index: w,
      value: changed.kg ? kg ?? null : old.value ?? null,
      reps: changed.reps ? reps || null : old.reps ?? null,
      sets: changed.sets ? sets ?? null : old.sets ?? null,
    };
  }).filter((r) => r.value != null || r.reps || r.sets != null);
}

// Al cambiar "en todos los días": lo que se tocó deja de ser propio del día en esas semanas
// (para que todos los días queden iguales). Devuelve { keep: filas que siguen, weeks: semanas a reescribir }.
export function dayRowsAfterAllDays({ existing, weeks, changed }) {
  const touched = (existing || []).filter((c) => weeks.includes(Number(c.week_index)));
  const keep = touched.map((c) => ({
    ...c,
    value: changed.kg ? null : c.value,
    reps: changed.reps ? null : c.reps,
    sets: changed.sets ? null : c.sets,
  })).filter((r) => r.value != null || r.reps || r.sets != null);
  return { keep, weeks: [...new Set(touched.map((c) => Number(c.week_index)))] };
}
