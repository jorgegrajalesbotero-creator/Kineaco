// Entrenos extra que registra el alumno (lo que hizo por su cuenta: correr, bici, partido...).
// Solo informativo: el coach los ve y le llega un aviso; no suman a racha, mascota ni retos.

export const EXTRA_KINDS = [
  { key: "correr", label: "Correr", emoji: "🏃" },
  { key: "caminar", label: "Caminar", emoji: "🚶" },
  { key: "bici", label: "Bici", emoji: "🚴" },
  { key: "nadar", label: "Nadar", emoji: "🏊" },
  { key: "deporte", label: "Deporte", emoji: "⚽" },
  { key: "gym", label: "Gym por mi cuenta", emoji: "🏋️" },
  { key: "otro", label: "Otro", emoji: "✨" },
];
export const EXTRA_INTENSITY = [
  { key: "suave", label: "Suave" },
  { key: "media", label: "Media" },
  { key: "fuerte", label: "Fuerte" },
];

export const extraKind = (key) => EXTRA_KINDS.find((k) => k.key === key) || EXTRA_KINDS[EXTRA_KINDS.length - 1];

// "8,2 km" · "850 m"
export function distanceText(m) {
  const n = Number(m);
  if (!n) return "";
  return n >= 1000 ? `${(n / 1000).toLocaleString("es-CO", { maximumFractionDigits: 1 })} km` : `${Math.round(n)} m`;
}

// "🏃 Correr · 45 min · 8,2 km · Media"
export function extraSummary(row, t = (x) => x) {
  const k = extraKind(row?.kind);
  const i = EXTRA_INTENSITY.find((x) => x.key === row?.intensity);
  return [`${k.emoji} ${t(k.label)}`, row?.minutes ? `${row.minutes} min` : "", distanceText(row?.distance_m), i ? t(i.label) : ""].filter(Boolean).join(" · ");
}

// Datos del reloj: "❤ 152 ppm (máx. 178) · 610 kcal"
export function watchSummary(row, t = (x) => x) {
  const hr = row?.avg_hr ? `❤ ${row.avg_hr} ${t("ppm")}${row.max_hr ? ` (${t("máx.")} ${row.max_hr})` : ""}` : "";
  return [hr, row?.calories ? `${row.calories} kcal` : ""].filter(Boolean).join(" · ");
}

// Revisa lo escrito antes de guardar. Devuelve el mensaje de error o "" si está bien.
export function validateExtra({ kind, minutes, doneOn }, today) {
  if (!EXTRA_KINDS.some((k) => k.key === kind)) return "Elija qué hizo.";
  if (minutes !== "" && minutes != null) {
    const n = Number(minutes);
    if (!Number.isInteger(n) || n < 1 || n > 600) return "Los minutos deben ser entre 1 y 600.";
  }
  if (!doneOn) return "Elija la fecha.";
  if (today && doneOn > today) return "La fecha no puede ser futura.";
  return "";
}

export async function loadExtras(supabase, userId, limit = 30) {
  const { data, error } = await supabase.from("student_extra_workouts").select("*").eq("user_id", userId)
    .order("done_on", { ascending: false }).order("created_at", { ascending: false }).limit(limit);
  return { rows: data || [], missing: !!error };
}

export async function addExtra(supabase, row) {
  return supabase.from("student_extra_workouts").insert(row).select("*").single();
}

export async function deleteExtra(supabase, id) {
  return supabase.from("student_extra_workouts").delete().eq("id", id);
}
