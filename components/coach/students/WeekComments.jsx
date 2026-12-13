"use client";

import { useEffect, useState } from "react";
import { MessageCircle, X } from "lucide-react";
import { useBackClose } from "@/lib/backStack";
import { supabase } from "@/lib/supabaseClient";

// "Ver su rutina": un botón pequeño ("2 comentarios") que abre una ventana con todos los comentarios
// que el alumno dejó en la semana, con el texto completo. Sirve para encontrar los de otros días
// ("Ver ese día"); en cada ejercicio también está su etiqueta.
export function WeekComments({ studentId, weekStart, refreshKey, currentDay, onGoDay, onReply }) {
  const [rows, setRows] = useState([]);
  const [open, setOpen] = useState(false);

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
    <>
      <div className="flex justify-end mb-2">
        <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 rounded-full border border-warning/40 bg-warning/10 text-warning text-xs font-medium px-3 py-1.5">
          <MessageCircle size={13} /> {rows.length} {rows.length === 1 ? "comentario" : "comentarios"}
        </button>
      </div>
      {open && <CommentsSheet rows={rows} ago={ago} currentDay={currentDay} onClose={() => setOpen(false)} onGoDay={(d) => { setOpen(false); onGoDay?.(d); }} onReply={onReply ? () => { setOpen(false); onReply(); } : null} />}
    </>
  );
}

function CommentsSheet({ rows, ago, currentDay, onClose, onGoDay, onReply }) {
  useBackClose(true, onClose);
  return (
    <div className="fixed inset-0 bg-black/60 flex items-end md:items-center justify-center z-[70]" onClick={onClose}>
      <div role="dialog" aria-label="Comentarios de la semana" onClick={(e) => e.stopPropagation()}
        className="bg-deep border border-white/[0.06] w-full max-w-md rounded-t-2xl md:rounded-2xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] md:pb-5 max-h-[85dvh] overflow-y-auto">
        <div className="flex items-center justify-between gap-3 mb-2">
          <p className="text-ink text-base font-semibold flex items-center gap-2"><MessageCircle size={16} className="text-warning" /> Comentarios de la semana</p>
          <button onClick={onClose} aria-label="Cerrar" className="text-muted"><X size={20} /></button>
        </div>
        <div className="divide-y divide-field">
          {rows.map((r) => (
            <div key={r.id || `${r.day_label}-${r.exercise_id}-${r.item_key}`} className="py-3">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-ink text-sm font-medium truncate">{r.name}</p>
                <p className="text-muted text-[11px] shrink-0">{r.day_label}{ago(r) ? ` · ${ago(r)}` : ""}</p>
              </div>
              <p className="text-soft text-sm mt-1 whitespace-pre-wrap break-words">&ldquo;{r.comment}&rdquo;</p>
              <div className="flex gap-3 mt-1.5">
                {r.day_label && r.day_label !== currentDay && <button onClick={() => onGoDay(r.day_label)} className="text-accent text-xs font-semibold">Ver ese día</button>}
                {onReply && <button onClick={onReply} className="text-accent text-xs font-semibold">Responder</button>}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
