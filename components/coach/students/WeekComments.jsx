"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp, MessageCircle } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";

// "Ver su rutina": todos los comentarios que el alumno dejó en los ejercicios de la semana,
// con el texto completo. Antes la notificación abría el día de hoy y, si el comentario era
// de otro día, no se encontraba. "Ver ese día" lleva al día del comentario.
export function WeekComments({ studentId, weekStart, refreshKey, currentDay, onGoDay, onReply }) {
  const [rows, setRows] = useState([]);
  const [open, setOpen] = useState(true);

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data, error } = await supabase.from("student_exercise_comments").select("*").eq("user_id", studentId).eq("week_start", weekStart);
      if (!alive || error) return;
      const list = data || [];
      const ids = [...new Set(list.map((r) => r.exercise_id).filter(Boolean))];
      let names = {};
      if (ids.length) {
        const { data: exs } = await supabase.from("exercises").select("id, name").in("id", ids);
        (exs || []).forEach((x) => { names[x.id] = x.name; });
      }
      if (!alive) return;
      const when = (r) => r.updated_at || r.created_at || "";
      setRows(list.map((r) => ({ ...r, name: names[r.exercise_id] || "Ejercicio" })).sort((a, b) => String(when(b)).localeCompare(String(when(a)))));
    })();
    return () => { alive = false; };
  }, [studentId, weekStart, refreshKey]);

  if (!rows.length) return null;

  const ago = (r) => {
    const t = r.updated_at || r.created_at;
    if (!t) return "";
    const d = new Date(t);
    return d.toLocaleDateString("es-CO", { weekday: "short", day: "numeric" }) + " " + d.toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit" });
  };

  return (
    <div className="bg-warning/10 border border-warning/30 rounded-2xl mb-3">
      <button type="button" onClick={() => setOpen((o) => !o)} className="w-full flex items-center gap-2 px-4 py-3 text-left">
        <MessageCircle size={15} className="text-warning shrink-0" />
        <span className="flex-1 text-ink text-sm font-semibold">Comentarios del alumno esta semana ({rows.length})</span>
        {open ? <ChevronUp size={16} className="text-muted" /> : <ChevronDown size={16} className="text-muted" />}
      </button>
      {open && (
        <div className="px-4 pb-3 divide-y divide-warning/20">
          {rows.map((r) => (
            <div key={r.id || `${r.day_label}-${r.exercise_id}-${r.item_key}`} className="py-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-ink text-sm font-medium truncate">{r.name}</p>
                <p className="text-muted text-[11px] shrink-0">{r.day_label}{ago(r) ? ` · ${ago(r)}` : ""}</p>
              </div>
              <p className="text-soft text-sm mt-1 whitespace-pre-wrap break-words">&ldquo;{r.comment}&rdquo;</p>
              <div className="flex gap-2 mt-2">
                {r.day_label && r.day_label !== currentDay && (
                  <button onClick={() => onGoDay?.(r.day_label)} className="bg-card text-ink text-xs rounded-lg px-3 py-1.5">Ver ese día</button>
                )}
                {onReply && <button onClick={onReply} className="bg-card text-accent text-xs font-medium rounded-lg px-3 py-1.5">Responder</button>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
