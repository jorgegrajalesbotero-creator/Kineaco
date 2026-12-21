// Comunidad: los alumnos de un mismo coach (o gimnasio) que decidieron entrar.
// Se ve: foto en miniatura, nombre, la mascota con su ánimo de hoy, el ejercicio que destacó hoy (sin peso),
// entrenamientos, racha y récords del mes (sin número). Nunca: pesos, medidas, fotos de progreso ni molestias.
// Todo lo de otros alumnos llega por funciones de la base (community_feed, community_challenges_for_me).
import { localDateString } from "@/lib/dates";

export const REACTIONS = [
  { key: "fuerza", emoji: "💪", label: "Fuerza" },
  { key: "fuego", emoji: "🔥", label: "Fuego" },
  { key: "aplauso", emoji: "👏", label: "Aplauso" },
];

// Logros de la mascota: su rama cambia con la constancia
export const PET_LEVELS = [
  { level: 0, name: "Rama", need: "Al empezar" },
  { level: 1, name: "Rama con hojas", need: "10 entrenamientos o 2 semanas seguidas cumpliendo" },
  { level: 2, name: "Rama en flor", need: "30 entrenamientos o 6 semanas seguidas cumpliendo" },
  { level: 3, name: "Rama dorada", need: "80 entrenamientos o 16 semanas seguidas cumpliendo" },
];

export const HIGHLIGHT_LABEL = { record: "Récord personal", destacado: "Destacó", elegido: "Su ejercicio del día" };

export async function loadMembership(supabase, userId) {
  const { data, error } = await supabase.from("community_members").select("*").eq("user_id", userId).maybeSingle();
  if (error) return { missing: true, member: null };
  return { missing: false, member: data };
}

export async function setMembership(supabase, userId, visible) {
  return supabase.from("community_members").upsert({ user_id: userId, visible, updated_at: new Date().toISOString() }, { onConflict: "user_id" }).select("*").single();
}

// Ejercicio destacado de hoy elegido por el alumno (null = el que propone la app)
export async function setHighlight(supabase, userId, exerciseId) {
  return supabase
    .from("community_members")
    .upsert({ user_id: userId, highlight_exercise_id: exerciseId || null, highlight_date: exerciseId ? localDateString() : null, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
}

export async function loadFeed(supabase) {
  const [{ data, error }, month] = await Promise.all([supabase.rpc("community_feed"), supabase.rpc("community_month_days")]);
  if (error) return { missing: true, members: [] };
  // Días entrenados en el mes (podio mensual). Sin el SQL nuevo, month_days queda vacío y se usa la semana.
  const days = Object.fromEntries((month.error ? [] : month.data || []).map((r) => [r.user_id, Number(r.month_days) || 0]));
  return { missing: false, monthly: !month.error, members: (data || []).map((m) => ({ ...m, month_days: month.error ? null : days[m.user_id] ?? 0 })) };
}

// Podio: los que más días entrenaron en el mes (o en la semana, si falta el SQL); empate → mejor racha
export function podiumOf(members, max = 5) {
  const daysOf = (m) => Number(m.month_days ?? m.week_days) || 0;
  return [...(members || [])].filter((m) => daysOf(m) > 0)
    .sort((a, b) => (daysOf(b) - daysOf(a)) || ((b.streak_weeks || 0) - (a.streak_weeks || 0)))
    .slice(0, max)
    .map((m) => ({ ...m, podium_days: daysOf(m) }));
}

// Tipos de reto (lo mismo que acepta la base: entrenos, series, checkins, records)
export const CHALLENGE_KINDS = [
  { key: "entrenos", label: "Entrenamientos (días entrenados)", one: "entrenamiento", many: "entrenamientos" },
  { key: "series", label: "Series registradas", one: "serie", many: "series" },
  { key: "checkins", label: "Check-ins del día", one: "check-in", many: "check-ins" },
  { key: "records", label: "Récords (superar su mejor peso)", one: "récord", many: "récords" },
];
export const challengeUnit = (kind, n = 2) => {
  const k = CHALLENGE_KINDS.find((x) => x.key === kind) || CHALLENGE_KINDS[0];
  return Number(n) === 1 ? k.one : k.many;
};

export async function loadChallenges(supabase) {
  const { data, error } = await supabase.rpc("community_challenges_for_me");
  return error ? [] : data || [];
}

export async function react(supabase, toUser, emoji) {
  return supabase.rpc("community_react", { p_to: toUser, p_emoji: emoji });
}

// Ejercicios que el alumno hizo hoy (para elegir su destacado)
export async function todayExercises(supabase, userId) {
  const from = new Date();
  from.setHours(0, 0, 0, 0);
  const { data } = await supabase.from("progress").select("exercise_id, exercises(name)").eq("user_id", userId).gte("completed_at", from.toISOString());
  const seen = new Map();
  (data || []).forEach((p) => { if (p.exercise_id && !seen.has(String(p.exercise_id))) seen.set(String(p.exercise_id), { id: p.exercise_id, name: p.exercises?.name || "Ejercicio" }); });
  return [...seen.values()];
}

// Avisos del coach en la comunidad (los ve quien está en la comunidad de ese coach)
export async function loadPosts(supabase) {
  // Los fijados van primero. Si el SQL nuevo todavía no está (sin "pinned"), se cargan como antes.
  let { data, error } = await supabase.from("community_posts").select("id, coach_id, body, created_at, pinned, edited_at").order("pinned", { ascending: false }).order("created_at", { ascending: false }).limit(30);
  if (error) ({ data, error } = await supabase.from("community_posts").select("id, coach_id, body, created_at").order("created_at", { ascending: false }).limit(20));
  return error ? [] : data || [];
}

export async function createPost(supabase, coachId, body) {
  return supabase.from("community_posts").insert({ coach_id: coachId, body: body.trim() });
}

export async function updatePost(supabase, id, patch) {
  return supabase.from("community_posts").update(patch).eq("id", id);
}

export async function deletePost(supabase, id) {
  return supabase.from("community_posts").delete().eq("id", id);
}

// Mi mascota: estadísticas (racha por semanas, entrenamientos...), lo desbloqueado y lo que tiene puesto.
// Si el SQL nuevo todavía no está, devuelve null y la app sigue funcionando como antes.
export async function loadMyPet(supabase) {
  const { data, error } = await supabase.rpc("my_pet_progress");
  return error ? null : data;
}

// Ponerle ropa / accesorios / fondo. La base revisa que esté desbloqueado.
export async function saveOutfit(supabase, items) {
  return supabase.rpc("set_pet_outfit", { p_items: items });
}

export const challengePct = (c) => Math.max(0, Math.min(100, Math.round(((Number(c.progress) || 0) / Math.max(1, Number(c.target) || 1)) * 100)));
