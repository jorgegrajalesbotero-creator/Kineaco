"use client";

import { useEffect, useRef, useState } from "react";
import { useScrollMemory } from "@/lib/useScrollMemory";
import { CalendarDays, Copy, CopyPlus, Download, Eye, Layers, Minus, Pencil, Plus, Trash2 } from "lucide-react";
import { ActionCard } from "@/components/ui/ActionCard";
import { useBackClose } from "@/lib/backStack";
import { WEEK_DAYS, localDateString } from "@/lib/dates";
import { supabase } from "@/lib/supabaseClient";
import { libraryRoutines } from "@/lib/libraryRoutines";
import { addDays, loadSchedule, mondayOf, parseDate, planLastDay, planStart, planWeekOf, plansOverlap, suggestedStart } from "@/lib/trainingPlan";
import { downloadPlanPdf } from "@/lib/planPdf";
import { DayRoutinesEditor } from "@/components/coach/programs/DayRoutinesEditor";
import { PanelLayout } from "./PanelLayout";
import { PlanPhasesEditor } from "./PlanPhasesEditor";
import { PlanLoadsEditor } from "./PlanLoadsEditor";
import { DAY_GOALS, cellKey, phaseType, planWeeks } from "@/lib/loadCalc";
import { PLAN_DURATIONS, PLAN_MODELS, defaultDayGoals, modelPhasesFor, planModel } from "@/lib/planModels";
import { Select } from "@/components/ui/Select";

const MAX_WEEKS = 52;
const str = (v) => (v == null ? "" : String(v));
const nOrNull = (v) => (v === "" || v == null ? null : Number(String(v).replace(",", ".")));
const setsOrNull = (v) => { const n = parseInt(String(v ?? ""), 10); return n > 0 ? Math.min(n, 20) : null; };
const phaseWeeksTotal = (phases) => phases.reduce((s, p) => s + (Number(p.weeks) || 0), 0);
const rirOrNull = (v) => { const n = nOrNull(v); return n == null || Number.isNaN(n) || n < 0 ? null : Math.min(10, Math.round(n * 2) / 2); };
const intOrNullStr = (v) => { const n = parseInt(String(v ?? ""), 10); return n > 0 ? n : null; };
// Fase guardada → formato del editor (todo texto)
const phaseToEdit = (p) => ({ phase_type: p.phase_type, name: p.name || "", weeks: str(p.weeks), pct_start: str(p.pct_start), pct_end: str(p.pct_end), reps_start: p.reps_start || "", reps_end: p.reps_end || "", sets_start: str(p.sets_start), sets_end: str(p.sets_end), rir_start: str(p.rir_start), rir_end: str(p.rir_end) });
// Días con rutina en la primera semana que tenga alguna (para los objetivos de la ondulante diaria)
const trainingDaysOf = (data) => { const w = (data || []).find((x) => Object.values(x).some((l) => l.length)) || {}; const days = WEEK_DAYS.filter((d) => (w[d] || []).length); return days.length ? days : ["Lunes", "Miércoles", "Viernes"]; };

// Corre todo lo que está en la semana >= desde (índice 1) en "delta" semanas
function shiftWeekKeys(obj, from, delta) {
  const out = {};
  Object.entries(obj).forEach(([k, v]) => {
    const w = Number(k);
    if (w >= from) { if (w + delta >= 1) out[w + delta] = v; } else out[w] = v;
  });
  return out;
}
function shiftCells(cells, from, delta) {
  const out = {};
  Object.entries(cells).forEach(([k, v]) => {
    const [ex, wStr] = k.split(":");
    const w = Number(wStr);
    if (w >= from) { if (w + delta >= 1) out[cellKey(ex, w + delta)] = v; } else out[k] = v;
  });
  return out;
}

const fmtDay = (d, withYear = false) => d.toLocaleDateString("es-CO", { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}) });

function planStatus(plan) {
  const today = new Date();
  const week = planWeekOf(plan, today);
  if (week) return { label: `En curso · semana ${week} de ${plan.weeks}`, tone: "text-accent" };
  if (planStart(plan) > today) return { label: `Empieza el ${fmtDay(planStart(plan))}`, tone: "text-soft" };
  return { label: "Terminado", tone: "text-muted" };
}

const emptyWeeks = (n) => Array.from({ length: n }, () => ({}));

// Pasa los días del plan guardado a [{ Lunes: [ids], ... }, ...]
function weeksFromPlan(plan) {
  const weeks = emptyWeeks(plan.weeks);
  [...(plan.training_plan_days || [])]
    .sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0))
    .forEach((d) => {
      const w = weeks[d.week_index - 1];
      if (w) w[d.day_label] = [...(w[d.day_label] || []), d.routine_id];
    });
  return weeks;
}

// Coach → alumno → Plan: plan por semanas (hasta 52) con fases, rutinas por día y cargas calculadas
export function PlanPanel({ student, onClose, onOpenPanel }) {
  const [plans, setPlans] = useState([]);
  const [fixed, setFixed] = useState([]);
  const [routines, setRoutines] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null); // { id?, name, start, weeks, data: [...] }
  const [week, setWeek] = useState(0);
  const [saving, setSaving] = useState(false);
  // Foto del plan al abrir el editor, para saber si hay cambios sin guardar
  const editBase = useRef(null);
  const savingRef = useRef(false);
  useEffect(() => {
    if (!editing) editBase.current = null;
    else if (editBase.current == null) editBase.current = JSON.stringify(editing);
  }, [editing]);
  // Con cambios sin guardar, el navegador avisa antes de cerrar o recargar la página
  useEffect(() => {
    if (!editing) return;
    const onLeave = (e) => {
      if (editBase.current != null && editBase.current !== JSON.stringify(editing)) { e.preventDefault(); e.returnValue = ""; }
    };
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [editing]);
  const [pdfBusy, setPdfBusy] = useState(null);
  const [tab, setTab] = useState("rutinas"); // rutinas | cargas
  const [templates, setTemplates] = useState([]);
  const [planRoutines, setPlanRoutines] = useState([]); // rutinas del plan con sus bloques y ejercicios (para Cargas)
  const [extraLoads, setExtraLoads] = useState([]); // ejercicios con cargas que ya no están en las rutinas
  const [catalog, setCatalog] = useState([]); // catálogo de ejercicios (para sustituir / agregar)

  // Todas las rutinas del plan, con TODOS sus bloques y ejercicios (en el orden en que se ven)
  const routineKey = editing ? [...new Set(editing.data.flatMap((w) => Object.values(w).flat()))].sort().join(",") : "";
  useEffect(() => {
    if (!editing) return;
    let cancel = false;
    (async () => {
      const ids = routineKey ? routineKey.split(",") : [];
      let rex = [];
      let blocks = [];
      if (ids.length > 0) {
        const [ex, bl] = await Promise.all([
          supabase
            .from("routine_exercises")
            .select("routine_id, exercise_id, block_id, item_key, sets, reps, order_index, target_weight_kg, rest_minutes, exercises(name)")
            .in("routine_id", ids)
            .order("order_index"),
          supabase.from("routine_blocks").select("id, routine_id, block_type, title, notes, order_index").in("routine_id", ids).order("order_index"),
        ]);
        rex = ex.data || [];
        blocks = bl.data || [];
      }
      const titleOf = (id) => {
        const r = routines.find((x) => String(x.id) === String(id));
        return r ? `${r.title || "Rutina"}${r.archived_at ? " (versión anterior)" : ""}` : "Rutina";
      };
      const list = ids.map((id) => {
        const rb = blocks.filter((b) => String(b.routine_id) === String(id));
        const pos = (blockId) => { const i = rb.findIndex((b) => b.id === blockId); return i < 0 ? 999 : i; };
        const items = rex
          .filter((r) => String(r.routine_id) === String(id))
          .sort((a, b) => pos(a.block_id) - pos(b.block_id) || (a.order_index ?? 0) - (b.order_index ?? 0));
        return { id, title: titleOf(id), blocks: rb, items };
      }).sort((a, b) => a.title.localeCompare(b.title, "es"));

      // Ejercicios con cargas guardadas que ya no están en ninguna rutina del plan (ni en sus cambios)
      const seen = new Set(rex.map((r) => String(r.exercise_id)));
      (editing.changes || []).forEach((c) => { if (c.exercise_id) seen.add(String(c.exercise_id)); });
      const mids = [...new Set((editing.loads || []).map((l) => String(l.exercise_id)).filter((id) => !seen.has(id)))];
      let extra = [];
      if (mids.length > 0) {
        const { data: exs } = await supabase.from("exercises").select("id, name").in("id", mids);
        extra = (exs || []).map((x) => ({ exercise_id: x.id, name: x.name }));
      }
      if (!cancel) { setPlanRoutines(list); setExtraLoads(extra); }
    })();
    return () => { cancel = true; };
  }, [routineKey, editing?.id, !!editing, routines]);

  async function load() {
    setLoading(true);
    const [schedule, { data: lib }, { data: tpls }, { data: cat }] = await Promise.all([
      loadSchedule(supabase, student.id, "id, title"),
      libraryRoutines(supabase, "id, title, level, goal", (q) => q.order("title"), { withArchived: true }),
      supabase.from("plan_templates").select("*, plan_template_phases(*), plan_template_days(*)").order("name"),
      supabase.from("exercises").select("id, name").order("name"),
    ]);
    setCatalog(cat || []);
    setTemplates(tpls || []);
    setPlans(schedule.plans);
    setFixed(schedule.fixed);
    setRoutines(lib || []);
    setLoading(false);
  }
  useEffect(() => { load(); }, [student.id]);

  // Semana base del alumno (sus días fijos) como { Lunes: [rutina, ...] }: con eso se llenan las semanas del plan nuevo
  const baseWeek = () => {
    const map = {};
    [...fixed].sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0)).forEach((a) => {
      if (a.routine_id) map[a.day_label] = [...(map[a.day_label] || []), a.routine_id];
    });
    return map;
  };
  // Plan nuevo: ya sale armado (ATR de 1 mes, con las rutinas de su semana base). Con elegir
  // el tipo y la duración se vuelve a armar solo.
  const startNew = () => {
    const base = baseWeek();
    setEditing({ id: null, name: "", start: suggestedStart(plans), weeks: 4, data: Array.from({ length: 4 }, () => JSON.parse(JSON.stringify(base))), phases: modelPhasesFor("atr", 4), weekOv: {}, loads: [], cells: {}, changes: [], model: "atr", dayGoals: {}, phasesAuto: true, autoRoutines: Object.keys(base).length > 0 });
    setTab("rutinas");
    setWeek(0);
  };
  // Plan nuevo desde una plantilla: fases (con %) y rutinas por semana. Las cargas (RM) son de cada alumno.
  const startFromTemplate = (tpl) => {
    const phases = [...(tpl.plan_template_phases || [])]
      .sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0))
      .map(phaseToEdit);
    const days = tpl.plan_template_days || [];
    const n = Math.min(MAX_WEEKS, Math.max(1, phaseWeeksTotal(phases) || Math.max(4, ...days.map((d) => d.week_index))));
    const data = emptyWeeks(n);
    [...days].sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0)).forEach((d) => {
      const w = data[d.week_index - 1];
      if (w) w[d.day_label] = [...(w[d.day_label] || []), d.routine_id];
    });
    setEditing({ id: null, name: tpl.name, start: suggestedStart(plans), weeks: n, data, phases, weekOv: {}, loads: [], cells: {}, changes: [], model: tpl.model || "atr", dayGoals: tpl.day_goals || {} });
    setWeek(0);
    setTab("rutinas");
  };

  const saveAsTemplate = async (plan) => {
    const name = prompt("Nombre de la plantilla:", plan.name || `Plan de ${plan.weeks} semanas`);
    if (!name || !name.trim()) return;
    const { data: ph } = await supabase.from("training_plan_phases").select("*").eq("plan_id", plan.id).order("order_index");
    const { data: tpl, error } = await supabase.from("plan_templates").insert({ name: name.trim().slice(0, 80), model: plan.model || "atr", day_goals: plan.day_goals || null }).select("id").single();
    if (error || !tpl) return alert("No se pudo crear la plantilla.");
    const phaseRows = (ph || []).map((p) => ({ template_id: tpl.id, order_index: p.order_index, phase_type: p.phase_type, name: p.name, weeks: p.weeks, pct_start: p.pct_start, pct_end: p.pct_end, reps_start: p.reps_start, reps_end: p.reps_end, sets_start: p.sets_start ?? null, sets_end: p.sets_end ?? null, rir_start: p.rir_start ?? null, rir_end: p.rir_end ?? null }));
    const dayRows = (plan.training_plan_days || []).map((d) => ({ template_id: tpl.id, week_index: d.week_index, day_label: d.day_label, routine_id: d.routine_id, order_index: d.order_index ?? 0 }));
    const res = await Promise.all([
      phaseRows.length ? supabase.from("plan_template_phases").insert(phaseRows) : { error: null },
      dayRows.length ? supabase.from("plan_template_days").insert(dayRows) : { error: null },
    ]);
    if (res.some((r) => r.error)) alert("La plantilla se creó, pero hubo un error con sus fases o rutinas.");
    else alert(`Plantilla "${name.trim()}" guardada. La encontrás en "Nuevo plan desde plantilla" de cualquier alumno.`);
    load();
  };

  const deleteTemplate = async (tpl) => {
    if (!confirm(`¿Eliminar la plantilla "${tpl.name}"? Los planes creados con ella no cambian.`)) return;
    const { error } = await supabase.from("plan_templates").delete().eq("id", tpl.id);
    if (error) return alert("No se pudo eliminar la plantilla.");
    load();
  };

  const startEdit = async (plan) => {
    const [{ data: ph }, { data: wk }, { data: ld }, { data: cl }, { data: ch }] = await Promise.all([
      supabase.from("training_plan_phases").select("*").eq("plan_id", plan.id).order("order_index"),
      supabase.from("training_plan_weeks").select("*").eq("plan_id", plan.id),
      supabase.from("training_plan_loads").select("*").eq("plan_id", plan.id),
      supabase.from("training_plan_load_cells").select("*").eq("plan_id", plan.id),
      // Si la tabla todavía no existe (SQL pendiente), simplemente no hay cambios
      supabase.from("training_plan_exercise_changes").select("*, exercises(name)").eq("plan_id", plan.id).order("order_index"),
    ]);
    const weekOv = {};
    (wk || []).forEach((r) => { weekOv[r.week_index] = { pct: str(r.pct), reps: r.reps || "", sets: str(r.sets), rir: str(r.rir) }; });
    const cells = {};
    (cl || []).forEach((c) => { cells[cellKey(c.exercise_id, c.week_index)] = { value: str(c.value), reps: c.reps || "", sets: str(c.sets) }; });
    setEditing({
      id: plan.id, name: plan.name || "", start: plan.start_date, weeks: plan.weeks, data: weeksFromPlan(plan),
      phases: (ph || []).map(phaseToEdit),
      weekOv,
      loads: (ld || []).map((l) => ({ exercise_id: l.exercise_id, from_week: l.from_week, base_type: l.base_type, weight_kg: str(l.weight_kg), reps: str(l.reps), rounding: Number(l.rounding) || 2.5, rep_min: str(l.rep_min), rep_max: str(l.rep_max), increment: str(l.increment) })),
      model: plan.model || "atr",
      dayGoals: plan.day_goals || {},
      cells,
      changes: (ch || []).map((c) => ({ ...c })),
    });
    setWeek(0);
    setTab("rutinas");
  };

  const setWeeks = (n) =>
    setEditing((e) => ({ ...e, weeks: n, data: Array.from({ length: n }, (_, i) => e.data[i] || {}) }));
  // Con fases, la duración del plan es la suma de sus semanas
  const setPhases = (phases, { auto = false } = {}) =>
    setEditing((e) => {
      const n = phases.length > 0 ? Math.min(MAX_WEEKS, Math.max(1, phaseWeeksTotal(phases))) : e.weeks;
      const base = e.autoRoutines ? baseWeek() : {};
      return { ...e, phases, phasesAuto: auto, weeks: n, data: Array.from({ length: n }, (_, i) => e.data[i] || JSON.parse(JSON.stringify(base))) };
    });
  // Tipo + duración → fases y semanas armadas solas. Solo pregunta si las fases se editaron a mano.
  const rebuildPlan = (modelKey, weeks) => {
    const m = planModel(modelKey);
    if (editing.phases.length > 0 && !editing.phasesAuto && !confirm(`¿Armar de nuevo las fases (${m.label}, ${weeks} semanas)? Las fases que editaste se reemplazan; las rutinas y las cargas no cambian.`)) return false;
    setPhases(modelPhasesFor(modelKey, weeks), { auto: true });
    return true;
  };
  // Repetir la semana actual: se duplica (rutinas, % y pesos escritos) y las siguientes se corren una semana
  const repeatWeek = () =>
    setEditing((e) => {
      if (e.weeks >= MAX_WEEKS) return e;
      const at = week + 1; // semana (1..n) que se repite
      const data = [...e.data.slice(0, at), JSON.parse(JSON.stringify(e.data[week] || {})), ...e.data.slice(at)];
      const weekOv = shiftWeekKeys(e.weekOv, at + 1, 1);
      if (e.weekOv[at]) weekOv[at + 1] = { ...e.weekOv[at] };
      const cells = shiftCells(e.cells, at + 1, 1);
      Object.entries(e.cells).forEach(([k, v]) => { const [ex, w] = k.split(":"); if (Number(w) === at) cells[cellKey(ex, at + 1)] = { ...v }; });
      const loads = e.loads.map((l) => (Number(l.from_week) > at ? { ...l, from_week: Number(l.from_week) + 1 } : l));
      const changes = (e.changes || []).map((c) => (Number(c.from_week) > at ? { ...c, from_week: Number(c.from_week) + 1 } : c));
      let phases = e.phases;
      if (phases.length > 0) {
        let cursor = 0;
        phases = phases.map((p) => {
          const n = Number(p.weeks) || 0;
          const hit = at > cursor && at <= cursor + n;
          cursor += n;
          return hit ? { ...p, weeks: String(n + 1) } : p;
        });
      }
      return { ...e, weeks: e.weeks + 1, data, weekOv, cells, loads, phases, changes };
    });
  // Quitar la semana actual: las siguientes se corren hacia atrás
  const removeWeek = () =>
    setEditing((e) => {
      if (e.weeks <= 1) return e;
      const at = week + 1;
      const weekOv = shiftWeekKeys(Object.fromEntries(Object.entries(e.weekOv).filter(([k]) => Number(k) !== at)), at + 1, -1);
      const cells = shiftCells(Object.fromEntries(Object.entries(e.cells).filter(([k]) => Number(k.split(":")[1]) !== at)), at + 1, -1);
      const loads = e.loads.map((l) => (Number(l.from_week) > at ? { ...l, from_week: Number(l.from_week) - 1 } : l));
      const changes = (e.changes || []).map((c) => (Number(c.from_week) > at ? { ...c, from_week: Math.max(1, Number(c.from_week) - 1) } : c));
      let phases = e.phases;
      if (phases.length > 0) {
        let cursor = 0;
        phases = phases
          .map((p) => {
            const n = Number(p.weeks) || 0;
            const hit = at > cursor && at <= cursor + n;
            cursor += n;
            return hit ? { ...p, weeks: String(n - 1) } : p;
          })
          .filter((p) => Number(p.weeks) > 0);
      }
      return { ...e, weeks: e.weeks - 1, data: e.data.filter((_, i) => i !== week), weekOv, cells, loads, phases, changes };
    });
  const setDay = (day, list) =>
    setEditing((e) => ({ ...e, data: e.data.map((w, i) => (i === week ? { ...w, [day]: list } : w)) }));
  const copyWeek = (toAll) =>
    setEditing((e) => ({
      ...e,
      data: e.data.map((w, i) => (i === week + 1 || (toAll && i > week) ? JSON.parse(JSON.stringify(e.data[week])) : w)),
    }));
  const fillFromFixed = () => {
    const map = {};
    [...fixed].sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0)).forEach((a) => {
      if (a.routine_id) map[a.day_label] = [...(map[a.day_label] || []), a.routine_id];
    });
    setEditing((e) => ({ ...e, data: e.data.map((w, i) => (i === week ? map : w)) }));
  };
  const clearWeek = () => setEditing((e) => ({ ...e, data: e.data.map((w, i) => (i === week ? {} : w)) }));

  // El plan siempre empieza un lunes
  const startMonday = editing ? localDateString(mondayOf(parseDate(editing.start || localDateString()))) : null;

  // Reemplaza todas las filas de una tabla del plan. Si la inserción falla, vuelve a poner
  // las filas que había, para no perder nada (antes se borraban y quedaba vacío).
  const replaceRows = async (table, planId, rows, { optional = false } = {}) => {
    const { data: old, error: readErr } = await supabase.from(table).select("*").eq("plan_id", planId);
    if (readErr) return optional && rows.length === 0 ? {} : { error: readErr };
    const { error: delErr } = await supabase.from(table).delete().eq("plan_id", planId);
    if (delErr) return { error: delErr };
    if (rows.length === 0) return {};
    const { error } = await supabase.from(table).insert(rows);
    if (error) {
      if (old?.length) await supabase.from(table).insert(old);
      return { error };
    }
    return {};
  };

  // Un solo cambio (quitar / sustituir) por ejercicio y semana: si hay dos, vale el último
  const dedupeChanges = (list) => {
    const out = [];
    const seen = new Map();
    (list || []).forEach((c) => {
      if (c.action === "add") { out.push(c); return; }
      const k = `${c.routine_id}|${c.item_key}|${Number(c.from_week) || 1}`;
      if (seen.has(k)) out[seen.get(k)] = c;
      else { seen.set(k, out.length); out.push(c); }
    });
    return out;
  };

  // silent = guardado automático: no pregunta ni cierra el editor; los errores se muestran como estado
  const save = async ({ silent = false } = {}) => {
    if (saving || savingRef.current) return;
    const fail = (msg) => { if (silent) setPlanAuto("error"); else alert(msg); };
    const snapAtStart = JSON.stringify(editing);
    const candidate = { start_date: startMonday, weeks: editing.weeks };
    const clash = plans.find((p) => p.id !== editing.id && plansOverlap(p, candidate));
    if (clash) return fail(`Las fechas se cruzan con otro plan (${fmtDay(planStart(clash))} – ${fmtDay(planLastDay(clash), true)}). Cambiá la fecha de inicio o la cantidad de semanas.`);
    const total = editing.data.reduce((s, w) => s + Object.values(w).reduce((x, l) => x + l.length, 0), 0);
    if (total === 0 && (silent || !confirm("El plan no tiene ninguna rutina. ¿Guardarlo igual?"))) return;

    const why = (err) => (err?.message ? `\n\nDetalle: ${err.message}` : "");
    const keep = "\n\nSus cambios siguen en pantalla: puede intentar Guardar de nuevo.";
    setSaving(true);
    savingRef.current = true;
    if (silent) setPlanAuto("guardando");
    try {
      const model = editing.model || "atr";
      const goals = model === "ondulante_diaria" ? Object.fromEntries(Object.entries(editing.dayGoals || {}).filter(([, g]) => g)) : null;
      const row = { user_id: student.id, name: editing.name.trim() || null, start_date: startMonday, weeks: editing.weeks, model, day_goals: goals && Object.keys(goals).length ? goals : null };
      let planId = editing.id;
      if (planId) {
        const { error } = await supabase.from("training_plans").update(row).eq("id", planId);
        if (error) return fail(`No se pudo guardar el plan.${why(error)}${keep}`);
      } else {
        const { data, error } = await supabase.from("training_plans").insert(row).select("id").single();
        if (error || !data) return fail(`No se pudo crear el plan.${why(error)}${keep}`);
        planId = data.id;
        setEditing((e) => (e ? { ...e, id: planId } : e)); // si algo falla después, el reintento no duplica el plan
      }
      const n = editing.weeks;

      const dayRows = [];
      editing.data.forEach((w, i) => {
        WEEK_DAYS.forEach((day) => {
          (w[day] || []).forEach((rid, order) => dayRows.push({ plan_id: planId, week_index: i + 1, day_label: day, routine_id: rid, order_index: order }));
        });
      });

      // Fases, % por semana, bases de carga y casillas escritas a mano
      const phaseRows = editing.phases
        .filter((p) => Number(p.weeks) > 0)
        .map((p, i) => ({ plan_id: planId, order_index: i, phase_type: p.phase_type, name: p.name.trim() || null, weeks: Number(p.weeks), pct_start: nOrNull(p.pct_start), pct_end: nOrNull(p.pct_end), reps_start: p.reps_start.trim() || null, reps_end: p.reps_end.trim() || null, sets_start: setsOrNull(p.sets_start), sets_end: setsOrNull(p.sets_end), rir_start: rirOrNull(p.rir_start), rir_end: rirOrNull(p.rir_end) }));
      const weekRows = Object.entries(editing.weekOv)
        .filter(([w]) => Number(w) <= n)
        .map(([w, v]) => ({ plan_id: planId, week_index: Number(w), pct: nOrNull(v.pct), reps: (v.reps || "").trim() || null, sets: setsOrNull(v.sets), rir: rirOrNull(v.rir) }))
        .filter((r) => r.pct != null || r.reps || r.sets != null || r.rir != null);
      const seenBase = new Set();
      const loadRows = editing.loads
        .filter((l) => Number(l.from_week) <= n && (l.base_type === "reps" || l.base_type === "rir"
          || (l.base_type === "double" && nOrNull(l.weight_kg) > 0 && intOrNullStr(l.rep_min) && intOrNullStr(l.rep_max) >= intOrNullStr(l.rep_min))
          || (nOrNull(l.weight_kg) > 0 && (l.base_type === "rm" || Number(l.reps) > 0))))
        .filter((l) => { const k = `${l.exercise_id}:${l.from_week}`; if (seenBase.has(k)) return false; seenBase.add(k); return true; })
        .map((l) => ({
          plan_id: planId, exercise_id: l.exercise_id, from_week: Number(l.from_week) || 1, base_type: l.base_type,
          weight_kg: l.base_type === "reps" ? null : nOrNull(l.weight_kg) > 0 ? nOrNull(l.weight_kg) : null,
          reps: l.base_type === "work" ? Number(l.reps) : null, rounding: Number(l.rounding) || 2.5,
          ...(l.base_type === "double" ? { rep_min: intOrNullStr(l.rep_min), rep_max: intOrNullStr(l.rep_max), increment: nOrNull(l.increment) > 0 ? nOrNull(l.increment) : null } : {}),
        }));
      const cellRows = Object.entries(editing.cells)
        .map(([k, v]) => { const [ex, w] = k.split(":"); return { plan_id: planId, exercise_id: ex, week_index: Number(w), value_type: "kg", value: nOrNull(v.value), reps: (v.reps || "").trim() || null, sets: setsOrNull(v.sets) }; })
        .filter((c) => c.week_index <= n && (c.value != null || c.reps || c.sets != null));

      // Cambios de ejercicios (quitar / sustituir / agregar) de este alumno
      const changeRows = dedupeChanges(editing.changes)
        .filter((c) => Number(c.from_week) <= n)
        .map((c, i) => ({
          plan_id: planId, routine_id: c.routine_id, from_week: Number(c.from_week) || 1, action: c.action,
          item_key: c.item_key || null, exercise_id: c.exercise_id || null, after_item_key: c.after_item_key || null,
          // Siempre con new_item_key: si una fila no lo trae, la base le pondría vacío y rechazaría todo el guardado
          new_item_key: c.new_item_key || (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : null),
          sets: setsOrNull(c.sets), reps: (c.reps || "").toString().trim() || null, rest_minutes: nOrNull(c.rest_minutes), order_index: i,
        }));

      // De a una tabla por vez (antes iban todas juntas y, con muchos cambios, alguna fallaba a medias)
      const steps = [
        ["training_plan_days", dayRows, "los días del plan"],
        ["training_plan_phases", phaseRows, "las fases"],
        ["training_plan_weeks", weekRows, "el % por semana"],
        ["training_plan_loads", loadRows, "las cargas"],
        ["training_plan_load_cells", cellRows, "los pesos escritos a mano"],
        ["training_plan_exercise_changes", changeRows, "los cambios de ejercicios", true],
      ];
      for (const [table, rows, label, optional] of steps) {
        const { error } = await replaceRows(table, planId, rows, { optional });
        if (error) return fail(`El plan se guardó, pero no se pudieron guardar ${label}.${why(error)}${keep}`);
      }
      if (silent) {
        editBase.current = snapAtStart;
        setPlanAuto("guardado");
      } else {
        setEditing(null);
        load();
      }
    } catch (err) {
      fail(`Se cortó la conexión mientras se guardaba.${why(err)}${keep}`);
    } finally {
      setSaving(false);
      savingRef.current = false;
      if (silent) setAutoTick((n) => n + 1); // por si cambió algo mientras se guardaba
    }
  };

  // Salir del editor: si hay cambios sin guardar, avisa antes de perderlos
  const closeEditor = () => {
    if (saving) return false;
    const dirty = editing && editBase.current != null && editBase.current !== JSON.stringify(editing);
    // Plan ya creado: lo pendiente se guarda solo al salir
    if (dirty && editing.id) {
      save({ silent: true }).then(load);
      setEditing(null);
      return true;
    }
    if (dirty && !confirm("Tiene cambios sin guardar en este plan. ¿Salir sin guardar?")) return false;
    setEditing(null);
    return true;
  };

  // Guardado automático de un plan ya creado: 2 segundos después del último cambio
  const [planAuto, setPlanAuto] = useState(""); // "" | "pendiente" | "guardando" | "guardado" | "error"
  const [autoTick, setAutoTick] = useState(0);
  const planSnap = editing ? JSON.stringify(editing) : "";
  useEffect(() => {
    if (!editing) { setPlanAuto(""); return undefined; }
    if (!editing.id || editBase.current == null || planSnap === editBase.current) return undefined;
    setPlanAuto("pendiente");
    const timer = setTimeout(() => save({ silent: true }), 2000);
    return () => clearTimeout(timer);
  }, [planSnap, autoTick]);
  useBackClose(!!editing, closeEditor); // "atrás" del celular sale del editor (avisa si hay cambios sin guardar)

  // Ejercicio nuevo creado desde Cargas y ejercicios: entra al catálogo general
  const createExercise = async (name, group) => {
    const { data, error } = await supabase.from("exercises").insert({ name: name.trim(), muscle_group: group?.trim() || null, video_url: null }).select("id, name").single();
    if (error || !data) {
      alert("No se pudo crear el ejercicio.");
      return null;
    }
    setCatalog((c) => [...c, data].sort((a, b) => a.name.localeCompare(b.name, "es")));
    return data;
  };

  const remove = async (plan) => {
    if (!confirm(`¿Eliminar el plan del ${fmtDay(planStart(plan))} al ${fmtDay(planLastDay(plan), true)}? El alumno vuelve a ver sus días fijos en esas fechas. Su historial de entrenamientos se conserva.`)) return;
    const { error } = await supabase.from("training_plans").delete().eq("id", plan.id);
    if (error) return alert("No se pudo eliminar: ");
    load();
  };

  const pdf = async (plan) => {
    setPdfBusy(plan.id);
    try {
      await downloadPlanPdf({ supabase, userId: student.id, plan, studentName: student.name, includeLoads: true });
    } catch {
      alert("No se pudo generar el PDF: ");
    }
    setPdfBusy(null);
  };

  const input = "w-full bg-field text-ink text-sm rounded-lg px-3 py-2 outline-none focus:ring-1 focus:ring-accent";
  const chip = "bg-field text-soft text-xs rounded-lg px-3 py-2 flex items-center gap-1.5 hover:text-ink disabled:opacity-40";

  useScrollMemory(!!editing);

  if (editing) {
    const wStart = addDays(parseDate(startMonday), week * 7);
    const countOf = (w) => Object.values(w).reduce((x, l) => x + l.length, 0);
    const weeksInfo = planWeeks(editing.phases, editing.weeks, editing.weekOv);
    const model = planModel(editing.model);
    // Cambiar el tipo: si no hay fases, se ponen las del tipo; si hay, se pregunta
    const chooseModel = (key) => {
      setEditing((x) => ({ ...x, model: key, dayGoals: key === "ondulante_diaria" && !Object.values(x.dayGoals || {}).some(Boolean) ? defaultDayGoals(trainingDaysOf(x.data)) : x.dayGoals }));
      rebuildPlan(key, editing.weeks);
    };
    const chooseDuration = (n) => {
      if (editing.phases.length === 0) return setWeeks(n);
      rebuildPlan(editing.model, n);
    };
    return (
      <PanelLayout title={editing.id ? "Editar plan" : "Nuevo plan"} subtitle={student.name} onClose={closeEditor} width="max-w-4xl">
        <p className={`text-xs -mt-4 mb-4 ${planAuto === "error" ? "text-danger" : planAuto === "guardado" ? "text-accent" : "text-muted"}`}>
          {!editing.id ? "Plan nuevo: se guarda con «Guardar plan». Después, los cambios se guardan solos."
            : planAuto === "pendiente" || planAuto === "guardando" ? "Guardando…"
            : planAuto === "guardado" ? "Guardado ✓"
            : planAuto === "error" ? "No se pudo guardar solo (revise las fechas o la conexión). Use «Guardar plan»."
            : "Los cambios se guardan solos."}
        </p>
        <div className="bg-card rounded-xl p-4 mb-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block sm:col-span-2">
            <span className="text-muted text-xs">Nombre del plan (opcional)</span>
            <input value={editing.name} maxLength={80} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="Ej: Mes 1 · Fuerza" className={`${input} mt-1`} />
          </label>
          <label className="block">
            <span className="text-muted text-xs">Empieza</span>
            <input type="date" value={editing.start} onChange={(e) => setEditing({ ...editing, start: e.target.value })} className={`${input} mt-1`} />
            <span className="text-muted text-[11px]">
              Siempre arranca un lunes: {fmtDay(parseDate(startMonday))} → termina el {fmtDay(addDays(parseDate(startMonday), editing.weeks * 7 - 1), true)}
            </span>
          </label>
          <div className="block">
            <span className="text-muted text-xs">Duración</span>
            <div className="flex flex-wrap gap-1.5 mt-1">
              {PLAN_DURATIONS.map((d) => (
                <button key={d.weeks} type="button" onClick={() => chooseDuration(d.weeks)}
                  className={`text-xs rounded-full px-3 py-1.5 ${editing.weeks === d.weeks ? "bg-accent text-app font-semibold" : "bg-field text-soft hover:text-ink"}`}>{d.label}</button>
              ))}
              <Select value={editing.weeks} onChange={(e) => chooseDuration(Number(e.target.value))} className="w-28" aria-label="Otra duración">
                {Array.from({ length: MAX_WEEKS }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>{n} {n === 1 ? "semana" : "semanas"}</option>
                ))}
              </Select>
            </div>
            <span className="text-muted text-[11px]">Las fases y las semanas se reparten solas según el tipo.</span>
          </div>
        </div>

        <div className="bg-card rounded-xl p-4 mb-4">
          <p className="text-ink text-sm font-medium mb-2">Tipo de planeación</p>
          <Select value={model.key} onChange={(e) => chooseModel(e.target.value)} className="w-full" aria-label="Tipo de planeación">
            {PLAN_MODELS.map((m) => <option key={m.key} value={m.key}>{m.label} · {m.short}</option>)}
          </Select>
          <p className="text-muted text-xs mt-2">{model.help}</p>
        </div>

        {model.key === "ondulante_diaria" && (
          <div className="bg-card rounded-xl p-4 mb-4">
            <p className="text-ink text-sm font-medium mb-1">Objetivo de cada día</p>
            <p className="text-muted text-xs mb-3">
              El % de la semana sale de las fases; cada día lo ajusta: fuerza +7,5 % (4-6 reps, +1 serie), hipertrofia igual (8-10 reps), potencia −10 % (3-5 reps), resistencia −12,5 % (12-15 reps, −1 serie).
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {WEEK_DAYS.map((d) => (
                <label key={d} className="block">
                  <span className="text-muted text-[11px]">{d}</span>
                  <Select value={editing.dayGoals?.[d] || ""} onChange={(e) => setEditing((x) => ({ ...x, dayGoals: { ...(x.dayGoals || {}), [d]: e.target.value } }))} className="w-full">
                    <option value="">Sin objetivo</option>
                    {DAY_GOALS.map((g) => <option key={g.key} value={g.key}>{g.label}</option>)}
                  </Select>
                </label>
              ))}
            </div>
          </div>
        )}

        <div className="bg-card rounded-xl p-4 mb-4">
          <div className="flex items-center justify-between gap-2 mb-2">
            <p className="text-ink text-sm font-medium flex items-center gap-2"><Layers size={15} className="text-accent" /> Fases</p>
            {!editing.phasesAuto && (
              <button onClick={() => rebuildPlan(model.key, editing.weeks || 4)} className={chip}>
                {editing.phases.length === 0 ? `Usar fases de ${model.label}` : "Volver a armarlas solas"}
              </button>
            )}
          </div>
          <p className="text-muted text-xs mb-3">
            {model.key === "rir"
              ? "Cada fase tiene reps, series y RIR (repeticiones en reserva) de inicio y de fin. Si deja el % vacío, sale solo de las reps + RIR. Todo se puede cambiar."
              : model.key === "doble"
                ? "La fase da las series. El peso y el rango de reps de cada ejercicio se ponen en Cargas y ejercicios: el peso sube solo cuando el alumno llega al tope del rango."
                : "Cada fase tiene su % del RM de inicio y de fin: la app los reparte entre sus semanas y calcula los pesos en Cargas. Todo se puede cambiar. Sin fases, el plan es solo de rutinas."}
          </p>
          <PlanPhasesEditor phases={editing.phases} onChange={(ph) => setPhases(ph)} showRir={!!model.showRir} types={model.phaseTypes} hidePct={!!model.hidePct} />
        </div>

        <div className="flex gap-1 bg-card rounded-xl p-1 mb-4">
          {[["rutinas", "Rutinas por semana"], ["cargas", "Cargas y ejercicios"]].map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} className={`flex-1 rounded-lg py-2 text-sm font-medium ${tab === k ? "bg-accent text-app" : "text-soft hover:text-ink"}`}>{l}</button>
          ))}
        </div>

        {tab === "cargas" ? (
          <div className="mb-6">
            <PlanLoadsEditor
              userId={student.id}
              model={model.key}
              dayGoals={editing.dayGoals || {}}
              startDate={startMonday}
              weeks={weeksInfo}
              routines={planRoutines}
              extra={extraLoads}
              catalog={catalog}
              onCreateExercise={createExercise}
              changes={editing.changes || []}
              onChanges={(changes) => setEditing((e) => ({ ...e, changes }))}
              loads={editing.loads}
              cells={editing.cells}
              weekOv={editing.weekOv}
              onLoads={(loads) => setEditing((e) => ({ ...e, loads }))}
              onCells={(cells) => setEditing((e) => ({ ...e, cells }))}
              onWeekOv={(weekOv) => setEditing((e) => ({ ...e, weekOv }))}
            />
          </div>
        ) : (
        <>

        <div className="flex gap-1.5 overflow-x-auto pb-2 mb-2 min-w-0 max-w-full">
          {editing.data.map((w, i) => {
            const info = weeksInfo[i];
            const color = info?.phase ? phaseType(info.phase.phase_type).color : null;
            return (
              <button key={i} onClick={() => setWeek(i)} style={color ? { boxShadow: `inset 0 -3px 0 ${color}` } : undefined}
                className={`shrink-0 rounded-lg px-3 py-2 text-xs font-medium ${i === week ? "bg-accent text-app" : "bg-card text-soft"}`}>
                Semana {i + 1}
                <span className={`ml-1.5 tabular-nums ${i === week ? "text-app/70" : "text-muted"}`}>{countOf(w)}</span>
              </button>
            );
          })}
        </div>
        <p className="text-muted text-xs mb-3">
          Semana {week + 1}: {fmtDay(wStart)} – {fmtDay(addDays(wStart, 6), true)}
          {weeksInfo[week]?.phase ? ` · ${weeksInfo[week].phase.name || phaseType(weeksInfo[week].phase.phase_type).label}${weeksInfo[week].pct != null ? ` · ${String(weeksInfo[week].pct).replace(".", ",")}%` : ""}` : ""}. Los días sin rutina son de descanso.
        </p>

        <DayRoutinesEditor days={editing.data[week] || {}} routines={routines} onChangeDay={setDay} savingDay={null} emptyLabel="Descanso" />

        <div className="flex flex-wrap gap-2 mt-3 mb-6">
          <button onClick={() => copyWeek(false)} disabled={week >= editing.weeks - 1} className={chip}><Copy size={13} /> Copiar a la semana {week + 2 <= editing.weeks ? week + 2 : ""}</button>
          <button onClick={() => copyWeek(true)} disabled={week >= editing.weeks - 1} className={chip}><Copy size={13} /> Copiar a todas las siguientes</button>
          {fixed.length > 0 && <button onClick={fillFromFixed} className={chip}><CalendarDays size={13} /> Traer sus días fijos</button>}
          <button onClick={clearWeek} className={`${chip} hover:text-danger`}><Trash2 size={13} /> Vaciar semana</button>
          <button onClick={repeatWeek} disabled={editing.weeks >= MAX_WEEKS} className={chip} title="Duplica esta semana y corre las siguientes"><CopyPlus size={13} /> Repetir esta semana</button>
          <button onClick={() => { if (confirm(`¿Quitar la semana ${week + 1}? Las siguientes se corren una semana antes.`)) { removeWeek(); setWeek((w) => Math.max(0, Math.min(w, editing.weeks - 2))); } }} disabled={editing.weeks <= 1} className={`${chip} hover:text-danger`}><Minus size={13} /> Quitar esta semana</button>
        </div>
        </>
        )}

        <div className="flex gap-2">
          <button onClick={save} disabled={saving} className="bg-accent text-app font-semibold px-6 py-2.5 rounded-lg text-sm disabled:opacity-60">
            {saving ? "Guardando..." : "Guardar plan"}
          </button>
          <button onClick={closeEditor} className="text-muted text-sm px-4">Cancelar</button>
        </div>
      </PanelLayout>
    );
  }

  return (
    <PanelLayout title="Plan de entrenamiento" subtitle={student.name} onClose={onClose}>
      <p className="text-soft text-sm mb-4">
        Armá el plan por semanas: el tipo de planeación (ATR, lineal, progresión doble, ondulante o por RIR), la rutina de cada día y las cargas, que se calculan solas. Mientras el plan está activo reemplaza sus días fijos y avanza solo cada lunes.
      </p>
      {onOpenPanel && (
        <button onClick={() => onOpenPanel("routine")} className="w-full mb-4 bg-card border border-accent/30 text-accent text-sm font-medium rounded-xl py-2.5 flex items-center justify-center gap-1.5">
          <Eye size={15} /> Ver y editar su rutina como el alumno (semana por semana)
        </button>
      )}
      <div className="flex flex-wrap items-center gap-2 mb-5">
        <button data-shortcut="new" title="Nuevo plan (N)" onClick={startNew} className="bg-accent text-app font-semibold px-4 py-2.5 rounded-lg text-sm flex items-center gap-2">
          <Plus size={16} /> Nuevo plan
        </button>
        {templates.length > 0 && (
          <Select size="lg" aria-label="Nuevo plan desde plantilla" value="" onChange={(e) => { const tpl = templates.find((x) => String(x.id) === e.target.value); if (tpl) startFromTemplate(tpl); }}>
            <option value="">Nuevo plan desde plantilla...</option>
            {templates.map((tpl) => <option key={tpl.id} value={tpl.id}>{tpl.name}</option>)}
          </Select>
        )}
      </div>

      {loading ? (
        <p className="text-muted text-sm">Cargando...</p>
      ) : plans.length === 0 ? (
        <p className="text-muted text-sm bg-card rounded-xl p-4">Todavía no tiene planes. Mientras tanto ve sus días fijos.</p>
      ) : (
        <div className="space-y-3">
          {[...plans].reverse().map((p) => {
            const st = planStatus(p);
            const count = (p.training_plan_days || []).length;
            return (
              <ActionCard key={p.id} onOpen={() => startEdit(p)} ariaLabel="Abrir plan" className="bg-card rounded-xl p-4"
                actions={[
                  { label: "Abrir y editar", icon: Pencil, onClick: () => startEdit(p) },
                  { label: "PDF", icon: Download, onClick: () => pdf(p) },
                  { label: "Guardar como plantilla", icon: Copy, onClick: () => saveAsTemplate(p) },
                  { label: "Eliminar", icon: Trash2, danger: true, onClick: () => remove(p) },
                ]}
                swipe={[{ label: "PDF", icon: Download, onClick: () => pdf(p) }, { label: "Eliminar", icon: Trash2, danger: true, onClick: () => remove(p) }]}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-ink text-sm font-medium truncate">{p.name || `Plan de ${p.weeks} semanas`}</p>
                    <p className="text-accent text-[11px] mt-0.5">{planModel(p.model).label}</p>
                    <p className="text-muted text-xs mt-0.5">
                      {fmtDay(planStart(p))} – {fmtDay(planLastDay(p), true)} · {p.weeks} semanas · {count} {count === 1 ? "rutina asignada" : "rutinas asignadas"}
                    </p>
                    <p className={`text-xs mt-1 ${st.tone}`}>{st.label}</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 mt-3">
                  <button onClick={() => startEdit(p)} className={chip}><Pencil size={13} /> Editar</button>
                  <button onClick={() => pdf(p)} disabled={pdfBusy === p.id} className={chip}><Download size={13} /> {pdfBusy === p.id ? "Generando..." : "PDF"}</button>
                  <button onClick={() => saveAsTemplate(p)} className={chip}><Copy size={13} /> Guardar como plantilla</button>
                  <button onClick={() => remove(p)} className={`${chip} hover:text-danger`}><Trash2 size={13} /> Eliminar</button>
                </div>
              </ActionCard>
            );
          })}
        </div>
      )}
      {templates.length > 0 && (
        <div className="mt-8">
          <p className="text-ink text-sm font-medium mb-2">Plantillas</p>
          <div className="bg-card rounded-xl">
            {templates.map((tpl) => {
              const ph = [...(tpl.plan_template_phases || [])].sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0));
              const weeksN = ph.reduce((x, p) => x + (p.weeks || 0), 0);
              const routinesN = (tpl.plan_template_days || []).length;
              return (
                <ActionCard key={tpl.id} onOpen={() => startFromTemplate(tpl)} ariaLabel={`Usar plantilla ${tpl.name}`} outerClassName="border-b border-field last:border-0" className="px-4 py-3 flex items-center gap-3"
                  actions={[{ label: "Usar esta plantilla", icon: Plus, onClick: () => startFromTemplate(tpl) }, { label: "Eliminar plantilla", icon: Trash2, danger: true, onClick: () => deleteTemplate(tpl) }]}
                  swipe={[{ label: "Eliminar", icon: Trash2, danger: true, onClick: () => deleteTemplate(tpl) }]}>
                  <div className="min-w-0 flex-1">
                    <p className="text-ink text-sm truncate">{tpl.name}</p>
                    <div className="flex h-1.5 rounded-full overflow-hidden mt-1.5 max-w-xs bg-field">
                      {ph.map((p, i) => <span key={i} style={{ flex: p.weeks || 1, background: phaseType(p.phase_type).color }} />)}
                    </div>
                    <p className="text-muted text-[11px] mt-1">{planModel(tpl.model).label} · {weeksN ? `${weeksN} semanas · ` : ""}{ph.length} {ph.length === 1 ? "fase" : "fases"} · {routinesN} {routinesN === 1 ? "rutina" : "rutinas"}</p>
                  </div>
                  <button onClick={() => startFromTemplate(tpl)} className={chip}><Plus size={13} /> Usar</button>
                  <button onClick={() => deleteTemplate(tpl)} aria-label="Eliminar plantilla" className={`${chip} hover:text-danger`}><Trash2 size={13} /></button>
                </ActionCard>
              );
            })}
          </div>
        </div>
      )}
    </PanelLayout>
  );
}
