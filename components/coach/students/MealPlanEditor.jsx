"use client";

import { useState } from "react";
import { Copy, FileDown, Plus, Search, Trash2, X } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { cleanDecimal } from "@/lib/numbers";
import { MAX_ITEMS, MAX_OPTIONS, PLAN_MEALS, foodAsItem, optionTotals, planDayTotals, sanitizePlan } from "@/lib/foods";
import { buildMealPlanPdf, mealPlanPdfName } from "@/lib/mealPlanPdf";
import { shareOrDownload } from "@/lib/receipt";
import { FoodPicker } from "@/components/student/nutrition/FoodPicker";

const LABELS = { desayuno: "Desayuno", almuerzo: "Almuerzo", cena: "Cena", snack: "Snacks" };
const fmt = (v) => Number(v || 0).toLocaleString("es-CO", { maximumFractionDigits: 1 });
const emptyManual = { name: "", kcal: "", p: "", c: "", f: "" };

// Plan de comidas diario del alumno: por comida, de 1 a 3 opciones con sus alimentos.
export function MealPlanEditor({ student, initial, targetKcal }) {
  const [plan, setPlan] = useState(() => initial?.plan || {});
  const [note, setNote] = useState(() => initial?.note || "");
  const [exists, setExists] = useState(!!initial);
  const [picking, setPicking] = useState(null); // { meal, idx, manual }
  const [manual, setManual] = useState(emptyManual);
  const [others, setOthers] = useState(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");

  const update = (meal, fn) => {
    setMsg("");
    setPlan((p) => {
      const opts = [...(p[meal] || [])].map((o) => ({ ...o, items: [...o.items] }));
      fn(opts);
      return { ...p, [meal]: opts };
    });
  };

  const addOption = (meal) => update(meal, (opts) => { if (opts.length < MAX_OPTIONS) opts.push({ title: "", items: [] }); });
  const removeOption = (meal, i) => update(meal, (opts) => opts.splice(i, 1));
  const setTitle = (meal, i, title) => update(meal, (opts) => { opts[i].title = title.slice(0, 60); });
  const removeItem = (meal, i, j) => update(meal, (opts) => opts[i].items.splice(j, 1));
  const pushItem = (meal, i, item) => update(meal, (opts) => { if (opts[i].items.length < MAX_ITEMS) opts[i].items.push(item); });

  const onPickFood = (food, grams) => {
    const item = foodAsItem(food, grams);
    if (item && picking) pushItem(picking.meal, picking.idx, item);
    setPicking(null);
  };

  const addManual = () => {
    if (!manual.name.trim() || !picking) return;
    const n = (v) => (v === "" ? null : Number(v));
    pushItem(picking.meal, picking.idx, { name: manual.name.trim().slice(0, 80), grams: null, kcal: n(manual.kcal), p: n(manual.p), c: n(manual.c), f: n(manual.f) });
    setManual(emptyManual);
    setPicking(null);
  };

  const save = async () => {
    const clean = sanitizePlan(plan);
    setSaving(true);
    const { error } = await supabase.from("meal_plans").upsert(
      { user_id: student.id, plan: clean, note: note.trim().slice(0, 500) || null, updated_at: new Date().toISOString() },
      { onConflict: "user_id" }
    );
    setSaving(false);
    if (error) {
      setMsg("No se pudo guardar. ¿Ya corriste el SQL de nutrición parte 2?");
      return;
    }
    setPlan(clean);
    setExists(true);
    setMsg("Plan guardado ✓ El alumno ya lo ve.");
  };

  const removePlan = async () => {
    if (!window.confirm(`¿Borrar el plan de comidas de ${student.name}?`)) return;
    const { error } = await supabase.from("meal_plans").delete().eq("user_id", student.id);
    if (error) {
      setMsg("No se pudo borrar.");
      return;
    }
    setPlan({});
    setNote("");
    setExists(false);
    setMsg("Plan borrado.");
  };

  const loadOthers = async () => {
    const { data, error } = await supabase.from("meal_plans").select("user_id, plan, note").neq("user_id", student.id);
    if (error || !data?.length) {
      setOthers([]);
      return;
    }
    const { data: names } = await supabase.from("profiles").select("id, full_name").in("id", data.map((d) => d.user_id));
    const nameOf = Object.fromEntries((names || []).map((p) => [p.id, p.full_name]));
    setOthers(data.map((d) => ({ ...d, name: nameOf[d.user_id] || "Alumno" })).sort((a, b) => a.name.localeCompare(b.name)));
  };

  const copyFrom = (userId) => {
    const o = others?.find((x) => x.user_id === userId);
    if (!o) return;
    setPlan(sanitizePlan(o.plan));
    setNote(o.note || "");
    setOthers(null);
    setMsg(`Copiado de ${o.name}. Revisalo y dale Guardar.`);
  };

  const pdf = async () => {
    const blob = buildMealPlanPdf({ studentName: student.name, plan: sanitizePlan(plan), note: note.trim(), targetKcal });
    await shareOrDownload(blob, mealPlanPdfName(student.name), "Plan de comidas");
  };

  const day = planDayTotals(plan);

  return (
    <div className="bg-card rounded-xl p-5 mt-4">
      <div className="flex flex-wrap items-start justify-between gap-2 mb-1">
        <p className="text-ink text-sm font-medium">Plan de comidas</p>
        <div className="flex gap-2">
          <button onClick={others ? () => setOthers(null) : loadOthers} className="flex items-center gap-1 text-xs text-soft border border-field rounded-full px-3 py-1">
            <Copy size={12} /> Copiar de otro alumno
          </button>
          <button onClick={pdf} disabled={!day.kcal && !Object.keys(sanitizePlan(plan)).length} className="flex items-center gap-1 text-xs text-soft border border-field rounded-full px-3 py-1 disabled:opacity-50">
            <FileDown size={12} /> PDF
          </button>
        </div>
      </div>
      <p className="text-muted text-xs mb-3">El mismo plan todos los días, con hasta 3 opciones por comida. El alumno toca «Lo comí» y queda registrado.</p>

      {others && (
        <div className="bg-field rounded-lg p-3 mb-3">
          {others.length === 0 ? (
            <p className="text-muted text-xs">Todavía no hay planes de otros alumnos.</p>
          ) : (
            <select defaultValue="" onChange={(e) => copyFrom(e.target.value)} className="w-full bg-card text-ink text-sm rounded-lg px-3 py-2 outline-none">
              <option value="" disabled>Elegí de quién copiar…</option>
              {others.map((o) => <option key={o.user_id} value={o.user_id}>{o.name}</option>)}
            </select>
          )}
        </div>
      )}

      <div className="space-y-4">
        {PLAN_MEALS.map((meal) => {
          const opts = plan[meal] || [];
          return (
            <div key={meal}>
              <div className="flex items-center justify-between mb-1.5">
                <p className="text-ink text-sm font-medium">{LABELS[meal]}</p>
                {opts.length < MAX_OPTIONS && (
                  <button onClick={() => addOption(meal)} className="text-accent text-xs font-medium">
                    {opts.length ? "+ Otra opción" : "+ Agregar opción"}
                  </button>
                )}
              </div>
              {opts.length === 0 && <p className="text-muted text-xs">Sin plan</p>}
              <div className="space-y-2">
                {opts.map((o, i) => {
                  const t = optionTotals(o);
                  const here = picking && picking.meal === meal && picking.idx === i;
                  return (
                    <div key={i} className="bg-field rounded-lg p-3">
                      <div className="flex items-center gap-2 mb-2">
                        <span className="text-muted text-[11px] shrink-0">Opción {i + 1}</span>
                        <input
                          value={o.title}
                          onChange={(e) => setTitle(meal, i, e.target.value)}
                          placeholder="Nombre (opcional)"
                          className="flex-1 bg-card text-ink text-xs rounded-md px-2 py-1 outline-none"
                        />
                        <button onClick={() => removeOption(meal, i)} aria-label="Quitar opción" className="text-muted p-1"><Trash2 size={14} /></button>
                      </div>
                      {o.items.map((it, j) => (
                        <div key={j} className="flex items-center gap-2 text-sm py-0.5">
                          <span className="text-ink flex-1">{it.name}{it.grams ? <span className="text-muted text-xs"> · {it.grams} g</span> : null}</span>
                          <span className="text-soft text-xs whitespace-nowrap">{it.kcal != null ? `${fmt(it.kcal)} kcal` : ""}</span>
                          <button onClick={() => removeItem(meal, i, j)} aria-label="Quitar alimento" className="text-muted"><X size={13} /></button>
                        </div>
                      ))}
                      {t.kcal > 0 && <p className="text-muted text-[11px] mt-1">{fmt(t.kcal)} kcal · P {fmt(t.p)} · C {fmt(t.c)} · G {fmt(t.f)}</p>}
                      {here && !picking.manual && (
                        <div className="mt-2"><FoodPicker onPick={onPickFood} onClose={() => setPicking(null)} actionLabel="Agregar al plan" /></div>
                      )}
                      {here && picking.manual && (
                        <div className="mt-2 grid grid-cols-2 sm:grid-cols-5 gap-2">
                          <input value={manual.name} onChange={(e) => setManual((m) => ({ ...m, name: e.target.value }))} placeholder="Alimento" maxLength={80} className="col-span-2 sm:col-span-1 bg-card text-ink text-xs rounded-md px-2 py-1.5 outline-none" />
                          {[["kcal", "kcal"], ["p", "Prot g"], ["c", "Carbos g"], ["f", "Grasas g"]].map(([k, ph]) => (
                            <input key={k} value={manual[k]} onChange={(e) => setManual((m) => ({ ...m, [k]: cleanDecimal(e.target.value, 1) }))} placeholder={ph} inputMode="decimal" className="bg-card text-ink text-xs rounded-md px-2 py-1.5 outline-none" />
                          ))}
                          <div className="col-span-2 sm:col-span-5 flex gap-2">
                            <button onClick={addManual} disabled={!manual.name.trim()} className="bg-accent text-app text-xs font-medium rounded-md px-3 py-1.5 disabled:opacity-50">Agregar</button>
                            <button onClick={() => setPicking(null)} className="text-soft text-xs">Cancelar</button>
                          </div>
                        </div>
                      )}
                      {!here && o.items.length < MAX_ITEMS && (
                        <div className="flex gap-3 mt-2">
                          <button onClick={() => setPicking({ meal, idx: i, manual: false })} className="flex items-center gap-1 text-accent text-xs"><Search size={12} /> Buscar alimento</button>
                          <button onClick={() => { setManual(emptyManual); setPicking({ meal, idx: i, manual: true }); }} className="flex items-center gap-1 text-soft text-xs"><Plus size={12} /> Escribir a mano</button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <label className="block mt-4">
        <span className="text-muted text-[11px]">Indicaciones para el alumno (opcional)</span>
        <textarea
          value={note}
          onChange={(e) => { setNote(e.target.value.slice(0, 500)); setMsg(""); }}
          rows={2}
          placeholder="Ej: tomá un vaso de agua antes de cada comida"
          className="block w-full bg-field text-ink text-sm rounded-lg px-3 py-2 outline-none focus:ring-1 focus:ring-accent mt-1"
        />
      </label>

      <div className="border-t border-field mt-4 pt-3 text-xs text-soft">
        Día con la opción 1: <span className="text-ink">{fmt(day.kcal)} kcal</span>
        {targetKcal ? ` de ${fmt(targetKcal)}` : ""} · P {fmt(day.p)} · C {fmt(day.c)} · G {fmt(day.f)}
      </div>

      <div className="flex flex-wrap items-center gap-2 mt-3">
        <button onClick={save} disabled={saving} className="bg-accent text-app text-sm font-medium rounded-lg px-4 py-2 disabled:opacity-60">
          {saving ? "Guardando..." : "Guardar plan"}
        </button>
        {exists && <button onClick={removePlan} className="bg-field text-danger text-sm rounded-lg px-4 py-2">Borrar plan</button>}
        {msg && <span className={`text-xs ${msg.includes("✓") || msg.startsWith("Copiado") || msg.startsWith("Plan borrado") ? "text-accent" : "text-danger"}`}>{msg}</span>}
      </div>
    </div>
  );
}
