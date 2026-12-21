"use client";

import { useState } from "react";
import { Check, Plus, X } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { cleanInt } from "@/lib/numbers";
import { BASE_HABITS, customHabitId, habitLabel, habitList, macroTargets, waterTarget } from "@/lib/nutrition";

// Límites iguales a los de la base de datos.
const FIELDS = [
  { key: "calories", label: "Calorías", unit: "kcal", min: 800, max: 6000 },
  { key: "protein_g", label: "Proteína", unit: "g", min: 20, max: 400 },
  { key: "carbs_g", label: "Carbohidratos", unit: "g", min: 0, max: 900 },
  { key: "fat_g", label: "Grasas", unit: "g", min: 10, max: 300 },
  { key: "water_ml", label: "Agua", unit: "ml", min: 500, max: 6000 },
];

// Metas y hábitos que el coach fija para un alumno. Vacío = automático.
export function NutritionCoachSettings({ student, profile, settings, onSaved }) {
  const [draft, setDraft] = useState(() =>
    Object.fromEntries(FIELDS.map((f) => [f.key, settings?.[f.key] != null ? String(settings[f.key]) : ""]))
  );
  const [habits, setHabits] = useState(() => habitList(settings?.habits).map((h) => h.id));
  const [extra, setExtra] = useState(() => (settings?.habits || []).filter((h) => !BASE_HABITS.some((b) => b.id === h)));
  const [newHabit, setNewHabit] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");

  const auto = macroTargets({ calories: profile?.target_calories, weightKg: profile?.weight_kg, protein: profile?.protein_g });
  const autoVals = { calories: auto.calories, protein_g: auto.protein, carbs_g: auto.carbs, fat_g: auto.fat, water_ml: waterTarget(profile?.weight_kg) };
  const options = [...BASE_HABITS.map((h) => h.id), ...extra];

  const toggle = (id) => setHabits((hs) => (hs.includes(id) ? hs.filter((h) => h !== id) : [...hs, id]));

  const addHabit = () => {
    const id = customHabitId(newHabit);
    if (!id || options.includes(id) || options.length >= 15) return;
    setExtra((e) => [...e, id]);
    setHabits((hs) => [...hs, id]);
    setNewHabit("");
  };

  const save = async (reset = false) => {
    setMsg("");
    const row = { user_id: student.id, updated_at: new Date().toISOString() };
    for (const f of FIELDS) {
      const v = reset || draft[f.key] === "" ? null : Number(draft[f.key]);
      if (v != null && (v < f.min || v > f.max)) {
        setMsg(`${f.label}: entre ${f.min} y ${f.max} ${f.unit}.`);
        return;
      }
      row[f.key] = v;
    }
    const isDefault = habits.length === BASE_HABITS.length && BASE_HABITS.every((b) => habits.includes(b.id));
    row.habits = reset || isDefault ? null : habits.slice(0, 15);
    if (!reset && habits.length === 0) {
      setMsg("Elegí al menos un hábito.");
      return;
    }
    setSaving(true);
    const { error } = await supabase.from("nutrition_coach_settings").upsert(row, { onConflict: "user_id" });
    setSaving(false);
    if (error) {
      setMsg("No se pudo guardar. ¿Ya corriste el SQL de nutrición en Supabase?");
      return;
    }
    if (reset) {
      setDraft(Object.fromEntries(FIELDS.map((f) => [f.key, ""])));
      setHabits(BASE_HABITS.map((b) => b.id));
      setExtra([]);
    }
    setMsg("Guardado ✓");
    onSaved?.(row);
  };

  return (
    <div className="bg-card rounded-xl p-5 mt-4">
      <p className="text-ink text-sm font-medium">Metas y hábitos del alumno</p>
      <p className="text-muted text-xs mb-3">Si dejás un campo vacío, se calcula solo (lo gris).</p>
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mb-4">
        {FIELDS.map((f) => (
          <label key={f.key} className="block">
            <span className="text-muted text-[11px]">{f.label} ({f.unit})</span>
            <input
              type="text"
              inputMode="numeric"
              value={draft[f.key]}
              onChange={(e) => setDraft((d) => ({ ...d, [f.key]: cleanInt(e.target.value).slice(0, 4) }))}
              placeholder={autoVals[f.key] != null ? String(autoVals[f.key]) : "—"}
              className="block w-full bg-field text-ink text-sm rounded-lg px-2.5 py-2 outline-none focus:ring-1 focus:ring-accent"
            />
          </label>
        ))}
      </div>
      <p className="text-muted text-[11px] mb-1.5">Hábitos que ve el alumno</p>
      <div className="flex flex-wrap gap-2 mb-2">
        {options.map((id) => {
          const on = habits.includes(id);
          return (
            <button
              key={id}
              onClick={() => toggle(id)}
              aria-pressed={on}
              className={`flex items-center gap-1 text-xs rounded-full px-3 py-1.5 ${on ? "bg-accent text-app font-medium" : "bg-field text-soft"}`}
            >
              {on && <Check size={12} />}
              {habitLabel(id)}
              {!BASE_HABITS.some((b) => b.id === id) && (
                <X
                  size={12}
                  aria-label="Quitar hábito"
                  onClick={(e) => { e.stopPropagation(); setExtra((x) => x.filter((h) => h !== id)); setHabits((hs) => hs.filter((h) => h !== id)); }}
                />
              )}
            </button>
          );
        })}
      </div>
      <div className="flex gap-2 mb-4">
        <input
          value={newHabit}
          onChange={(e) => setNewHabit(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && addHabit()}
          maxLength={50}
          placeholder="Agregar hábito propio, ej: Caminar 30 min"
          className="flex-1 bg-field text-ink text-sm rounded-lg px-3 py-2 outline-none focus:ring-1 focus:ring-accent"
        />
        <button onClick={addHabit} disabled={!newHabit.trim()} className="bg-field text-ink rounded-lg px-3 disabled:opacity-50" aria-label="Agregar hábito">
          <Plus size={16} />
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => save(false)} disabled={saving} className="bg-accent text-app text-sm font-medium rounded-lg px-4 py-2 disabled:opacity-60">
          {saving ? "Guardando..." : "Guardar"}
        </button>
        <button onClick={() => save(true)} disabled={saving} className="bg-field text-soft text-sm rounded-lg px-4 py-2 disabled:opacity-60">
          Volver a automático
        </button>
        {msg && <span className={`text-xs ${msg.endsWith("✓") ? "text-accent" : "text-danger"}`}>{msg}</span>}
      </div>
    </div>
  );
}
