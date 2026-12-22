// Borrador de plan de comidas con IA (Claude). Solo el coach del alumno puede pedirlo.
// La llave ANTHROPIC_API_KEY vive solo en el servidor (Vercel). Al modelo NO se le envía
// el nombre ni los datos de contacto del alumno: solo metas, tipo de alimentación y alergias.
import { createClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { macroTargets } from "@/lib/nutrition";
import { AI_DAILY_LIMIT, AI_MODEL, PLAN_TOOL, examplesText, planFromAi, studentBrief, systemPrompt, userPrompt } from "@/lib/aiMealPlan";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const json = (body, status = 200) => Response.json(body, { status });
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function callerClient(token) {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function POST(request) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return json({ error: "La IA todavía no está configurada: falta la llave ANTHROPIC_API_KEY en Vercel." }, 503);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Pedido inválido" }, 400);
  }
  const studentId = String(body?.studentId || "");
  if (!UUID_RE.test(studentId)) return json({ error: "Pedido inválido" }, 400);

  // Quién llama: debe ser coach de ese alumno (las mismas reglas de la base)
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Sin sesión" }, 401);
  const db = supabaseAdmin();
  const { data: { user } = {}, error: authError } = await db.auth.getUser(token);
  if (authError || !user) return json({ error: "Sin sesión" }, 401);
  const asCaller = callerClient(token);
  const [{ data: coach }, { data: staff }] = await Promise.all([
    asCaller.rpc("is_coach"),
    asCaller.rpc("is_staff_for", { p_user: studentId }),
  ]);
  if (!coach || !staff) return json({ error: "No autorizado" }, 403);

  // Límite diario por coach
  const since = new Date();
  since.setHours(0, 0, 0, 0);
  const { count, error: usageError } = await db.from("ai_usage").select("id", { count: "exact", head: true }).eq("coach_id", user.id).gte("created_at", since.toISOString());
  if (usageError) return json({ error: "Falta correr el SQL del borrador con IA en Supabase." }, 503);
  if ((count || 0) >= AI_DAILY_LIMIT) return json({ error: `Llegaste al límite de ${AI_DAILY_LIMIT} borradores por hoy.` }, 429);

  // Datos del alumno, leídos con la sesión del coach (respetan las reglas de acceso)
  const [profile, settings, intake, rules, others] = await Promise.all([
    asCaller.from("nutrition_profiles").select("target_calories, protein_g, weight_kg, goal").eq("user_id", studentId).maybeSingle(),
    asCaller.from("nutrition_coach_settings").select("calories, protein_g, carbs_g, fat_g").eq("user_id", studentId).maybeSingle(),
    asCaller.from("intake_forms").select("diet_type, meals_per_day, food_dislikes, food_allergies, needs_nutritionist").eq("user_id", studentId).maybeSingle(),
    asCaller.from("coach_ai_settings").select("rules").eq("coach_id", user.id).maybeSingle(),
    asCaller.from("meal_plans").select("plan").neq("user_id", studentId).order("updated_at", { ascending: false }).limit(3),
  ]);
  const p = profile.data;
  const targets = macroTargets({ calories: p?.target_calories, weightKg: p?.weight_kg, protein: p?.protein_g, coach: settings.data || null });
  if (!targets.calories) return json({ error: "El alumno todavía no tiene meta de calorías. Que complete Nutrición o ponela en sus metas." }, 400);
  const fi = intake.error ? {} : intake.data || {};

  const payload = {
    model: AI_MODEL,
    max_tokens: 4000,
    system: systemPrompt({ coachRules: rules.error ? "" : rules.data?.rules }),
    tools: [PLAN_TOOL],
    tool_choice: { type: "tool", name: PLAN_TOOL.name },
    messages: [{ role: "user", content: userPrompt({ brief: studentBrief({ targets, intake: fi, goal: p?.goal }), examples: examplesText((others.data || []).map((o) => o.plan)) }) }],
  };

  let result;
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(55000),
    });
    result = await res.json().catch(() => null);
    if (!res.ok) {
      console.error("IA plan de comidas:", res.status, result?.error?.type);
      return json({ error: res.status === 401 ? "La llave de la IA no es válida. Revisala en Vercel." : "La IA no respondió. Intentá de nuevo en un momento." }, 502);
    }
  } catch {
    return json({ error: "La IA tardó demasiado. Intentá de nuevo." }, 504);
  }

  const toolUse = (result?.content || []).find((c) => c.type === "tool_use" && c.name === PLAN_TOOL.name);
  const draft = planFromAi(toolUse?.input, { allergies: fi.food_allergies || "", targetKcal: targets.calories });

  await db.from("ai_usage").insert({
    coach_id: user.id,
    student_id: studentId,
    model: AI_MODEL,
    input_tokens: result?.usage?.input_tokens ?? null,
    output_tokens: result?.usage?.output_tokens ?? null,
  });

  return json({ ...draft, requiresReview: !!fi.needs_nutritionist, targets });
}
