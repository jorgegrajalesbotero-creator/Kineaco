"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { tr } from "@/lib/i18n";
import { localDateString } from "@/lib/dates";
import { useBackClose } from "@/lib/backStack";
import { EXTRA_INTENSITY, EXTRA_KINDS, addExtra, deleteExtra, extraSummary, loadExtras, validateExtra } from "@/lib/extraWorkouts";

// Inicio del alumno: "＋ Registrar entreno extra" (lo que hizo por su cuenta) y los de esta semana.
// Es solo informativo para su coach: no suma a racha, mascota ni retos.
export function ExtraWorkoutCard({ userId }) {
  const [rows, setRows] = useState([]);
  const [missing, setMissing] = useState(false);
  const [open, setOpen] = useState(false);

  async function load() {
    const r = await loadExtras(supabase, userId, 10);
    setRows(r.rows);
    setMissing(r.missing);
  }
  useEffect(() => { if (userId) load(); }, [userId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Solo los de los últimos 7 días, para no ocupar espacio
  const [weekAgo] = useState(() => localDateString(new Date(Date.now() - 6 * 86400000)));
  const recent = rows.filter((r) => r.done_on >= weekAgo);

  const remove = async (r) => {
    if (!confirm(tr("¿Borrar este entreno extra?"))) return;
    const { error } = await deleteExtra(supabase, r.id);
    if (error) return alert(tr("No se pudo borrar."));
    setRows((list) => list.filter((x) => x.id !== r.id));
  };

  if (missing) return null; // la tabla todavía no está en Supabase

  return (
    <div className="mt-4">
      <button type="button" onClick={() => setOpen(true)}
        className="w-full flex items-center justify-center gap-2 border border-dashed border-field-strong text-accent text-sm font-medium rounded-2xl py-3 hover:bg-accent/10 active:scale-[0.99] transition-transform">
        <Plus size={16} /> {tr("Registrar entreno extra")}
      </button>
      {recent.length > 0 && (
        <div className="mt-2 space-y-1.5">
          {recent.map((r) => (
            <div key={r.id} className="flex items-center gap-2 bg-card rounded-xl pl-3 pr-1 py-1.5 text-xs">
              <span className="flex-1 min-w-0 truncate text-ink">{extraSummary(r, tr)}</span>
              <span className="text-muted shrink-0">{new Date(`${r.done_on}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric" })}</span>
              <button onClick={() => remove(r)} aria-label={tr("Borrar")} className="w-8 h-8 rounded-lg text-soft flex items-center justify-center hover:text-danger shrink-0"><Trash2 size={13} /></button>
            </div>
          ))}
        </div>
      )}
      {open && <ExtraWorkoutSheet userId={userId} onClose={() => setOpen(false)} onSaved={(row) => { setRows((l) => [row, ...l]); setOpen(false); }} />}
    </div>
  );
}

function ExtraWorkoutSheet({ userId, onClose, onSaved }) {
  useBackClose(true, onClose);
  const today = localDateString();
  const [kind, setKind] = useState("correr");
  const [doneOn, setDoneOn] = useState(today);
  const [minutes, setMinutes] = useState("");
  const [intensity, setIntensity] = useState("media");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const save = async () => {
    const problem = validateExtra({ kind, minutes, doneOn }, today);
    if (problem) return setErr(tr(problem));
    setBusy(true);
    const { data, error } = await addExtra(supabase, { user_id: userId, kind, done_on: doneOn, minutes: minutes ? Number(minutes) : null, intensity, note: note.trim() || null });
    setBusy(false);
    if (error) return setErr(tr("No se pudo guardar. Revise su conexión e intente de nuevo."));
    onSaved(data);
  };

  const chip = (on) => `text-xs rounded-full px-3 py-1.5 ${on ? "bg-accent text-app font-semibold" : "bg-field text-soft"}`;
  const field = "w-full bg-field text-ink text-sm rounded-xl px-3 py-2.5 outline-none focus:ring-1 focus:ring-accent";
  return (
    <div className="fixed inset-0 bg-black/60 flex items-end md:items-center justify-center z-[80]" onClick={onClose}>
      <div role="dialog" aria-label={tr("Registrar entreno extra")} onClick={(e) => e.stopPropagation()}
        className="bg-panel border border-white/[0.06] w-full max-w-md rounded-t-3xl md:rounded-3xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] max-h-[92dvh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3 mb-1">
          <p className="text-ink text-base font-semibold">{tr("Registrar entreno extra")}</p>
          <button onClick={onClose} aria-label={tr("Cerrar")} className="text-muted"><X size={20} /></button>
        </div>
        <p className="text-muted text-xs mb-4">{tr("Lo que hizo por su cuenta. Su coach lo verá.")}</p>
        <div className="flex flex-wrap gap-1.5 mb-3">
          {EXTRA_KINDS.map((k) => <button key={k.key} type="button" onClick={() => setKind(k.key)} className={chip(kind === k.key)}>{k.emoji} {tr(k.label)}</button>)}
        </div>
        <div className="grid grid-cols-2 gap-2 mb-3">
          <label className="block"><span className="text-muted text-[11px]">{tr("Fecha")}</span>
            <input type="date" value={doneOn} max={today} onChange={(e) => setDoneOn(e.target.value)} className={field} />
          </label>
          <label className="block"><span className="text-muted text-[11px]">{tr("Minutos (opcional)")}</span>
            <input inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/\D/g, "").slice(0, 3))} placeholder="45" className={field} />
          </label>
        </div>
        <p className="text-muted text-[11px] mb-1">{tr("Intensidad")}</p>
        <div className="flex gap-1.5 mb-3">
          {EXTRA_INTENSITY.map((i) => <button key={i.key} type="button" onClick={() => setIntensity(i.key)} className={`flex-1 ${chip(intensity === i.key)}`}>{tr(i.label)}</button>)}
        </div>
        <textarea value={note} maxLength={2000} rows={3} onChange={(e) => setNote(e.target.value)} placeholder={tr("Nota (opcional): cómo le fue, distancia, cómo se sintió…")} className={`${field} resize-none`} />
        {err && <p className="text-danger text-xs mt-2">{err}</p>}
        <button onClick={save} disabled={busy} className="w-full mt-4 bg-accent text-app text-sm font-semibold rounded-xl py-3 disabled:opacity-60">{busy ? tr("Guardando...") : tr("Guardar")}</button>
      </div>
    </div>
  );
}
