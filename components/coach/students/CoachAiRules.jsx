"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";

// Reglas propias del coach que la IA sigue al armar borradores (sirven para todos sus alumnos).
export function CoachAiRules({ onClose }) {
  const [rules, setRules] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    let alive = true;
    supabase.auth.getUser().then(({ data }) => {
      const id = data?.user?.id;
      if (!id) return;
      supabase.from("coach_ai_settings").select("rules").eq("coach_id", id).maybeSingle()
        .then(({ data: row, error }) => {
          if (!alive) return;
          if (error) setMsg("Falta correr el SQL del borrador con IA.");
          else setRules(row?.rules || "");
        });
    });
    return () => { alive = false; };
  }, []);

  const save = async () => {
    setSaving(true);
    setMsg("");
    const { data } = await supabase.auth.getUser();
    const { error } = await supabase.from("coach_ai_settings").upsert(
      { coach_id: data?.user?.id, rules: rules.trim().slice(0, 4000) || null, updated_at: new Date().toISOString() },
      { onConflict: "coach_id" }
    );
    setSaving(false);
    setMsg(error ? "No se pudo guardar. ¿Ya corriste el SQL del borrador con IA?" : "Reglas guardadas ✓");
  };

  return (
    <div className="bg-field rounded-lg p-3 mb-3">
      <p className="text-ink text-xs font-medium mb-1">Mis reglas para la IA</p>
      <p className="text-muted text-[11px] mb-2">Valen para todos tus alumnos. Ej: «Siempre arepa o avena al desayuno. Nada de embutidos. Porciones de proteína de 120 a 150 g.» La IA también imita los planes que ya guardaste.</p>
      <textarea
        value={rules}
        onChange={(e) => { setRules(e.target.value.slice(0, 4000)); setMsg(""); }}
        rows={5}
        className="block w-full bg-card text-ink text-sm rounded-lg px-3 py-2 outline-none focus:ring-1 focus:ring-accent"
      />
      <div className="flex items-center gap-2 mt-2">
        <button onClick={save} disabled={saving} className="bg-accent text-app text-xs font-medium rounded-md px-3 py-1.5 disabled:opacity-60">{saving ? "Guardando..." : "Guardar reglas"}</button>
        <button onClick={onClose} className="text-soft text-xs">Cerrar</button>
        {msg && <span className={`text-xs ${msg.endsWith("✓") ? "text-accent" : "text-danger"}`}>{msg}</span>}
        <span className="text-muted text-[10px] ml-auto">{rules.length}/4000</span>
      </div>
    </div>
  );
}
