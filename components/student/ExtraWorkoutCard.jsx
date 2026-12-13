"use client";

import { useEffect, useState } from "react";
import { Activity, ArrowLeft, Bike, CalendarDays, ChevronDown, ChevronUp, Dumbbell, Flame, Footprints, Pencil, Plus, Sparkles, Trash2, Volleyball, Watch, Waves, X } from "lucide-react";
import { InfoNote } from "@/components/ui/InfoTip";
import { supabase } from "@/lib/supabaseClient";
import { tr } from "@/lib/i18n";
import { localDateString } from "@/lib/dates";
import { useBackClose } from "@/lib/backStack";
import { EXTRA_INTENSITY, EXTRA_KINDS, addExtra, deleteExtra, distanceText, extraSummary, loadExtras, validateExtra, watchSummary } from "@/lib/extraWorkouts";
import { readActivityFile } from "@/lib/activityFile";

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
              <span className="flex-1 min-w-0 truncate text-ink">{extraSummary(r, tr)}{r.avg_hr ? <span className="text-muted"> · ❤ {r.avg_hr}</span> : null}</span>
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

// Fila que se abre al tocarla (y se cierra al elegir)
function Row({ id, openRow, onToggle, icon: Icon, text, children }) {
  const open = openRow === id;
  return (
    <div className={`rounded-xl border ${open ? "border-accent/50" : "border-field-strong"}`}>
      <button type="button" onClick={() => onToggle(id)} className="w-full flex items-center gap-3 px-3.5 py-3 text-left">
        <Icon size={17} className="text-accent shrink-0" />
        <span className="flex-1 min-w-0 text-ink text-sm truncate">{text}</span>
        {open ? <ChevronUp size={16} className="text-muted" /> : <ChevronDown size={16} className="text-muted" />}
      </button>
      {open && <div className="px-3.5 pb-3.5">{children}</div>}
    </div>
  );
}

// Ícono de cada tipo (en vez de emojis, como el resto de la app)
const KIND_ICON = { correr: Activity, caminar: Footprints, bici: Bike, nadar: Waves, deporte: Volleyball, gym: Dumbbell, otro: Sparkles };
const MINUTE_CHIPS = [15, 30, 45, 60, 90];

// Registrar entreno extra en dos pasos: primero cómo (a mano o con el archivo del reloj),
// después un formulario corto donde cada fila se abre al tocarla y se cierra al elegir.
function ExtraWorkoutSheet({ userId, onClose, onSaved }) {
  useBackClose(true, onClose);
  const today = localDateString();
  const [step, setStep] = useState("choose"); // choose | form
  const [openRow, setOpenRow] = useState(null); // kind | when | intensity
  const [kind, setKind] = useState("correr");
  const [doneOn, setDoneOn] = useState(today);
  const [minutes, setMinutes] = useState("");
  const [intensity, setIntensity] = useState("media");
  const [note, setNote] = useState("");
  const [showNote, setShowNote] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [watch, setWatch] = useState(null); // datos leídos del archivo del reloj
  const [reading, setReading] = useState(false);

  // Archivo de Garmin (u otro reloj): llena el formulario con lo que trae
  const pickFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setErr("");
    setReading(true);
    try {
      const r = await readActivityFile(file);
      setWatch(r);
      setKind(r.kind);
      if (r.doneOn && r.doneOn <= today) setDoneOn(r.doneOn);
      if (r.minutes) setMinutes(String(r.minutes));
      setStep("form");
    } catch (x) {
      setErr(tr(x.message || "No se pudo leer el archivo."));
    }
    setReading(false);
  };

  const save = async () => {
    const problem = validateExtra({ kind, minutes, doneOn }, today);
    if (problem) return setErr(tr(problem));
    setBusy(true);
    const fromWatch = watch ? { distance_m: watch.distanceM, avg_hr: watch.avgHr, max_hr: watch.maxHr, calories: watch.calories, source: "archivo" } : {};
    const { data, error } = await addExtra(supabase, { user_id: userId, kind, done_on: doneOn, minutes: minutes ? Number(minutes) : null, intensity, note: note.trim() || null, ...fromWatch });
    setBusy(false);
    if (error) return setErr(tr("No se pudo guardar. Revise su conexión e intente de nuevo."));
    onSaved(data);
  };

  const toggle = (row) => setOpenRow((r) => (r === row ? null : row));
  const k = EXTRA_KINDS.find((x) => x.key === kind) || EXTRA_KINDS[0];
  const KindIcon = KIND_ICON[kind] || Sparkles;
  const dayText = doneOn === today ? tr("Hoy") : new Date(`${doneOn}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  const whenText = [dayText, minutes ? `${minutes} min` : ""].filter(Boolean).join(" · ");
  const intensityText = tr(EXTRA_INTENSITY.find((x) => x.key === intensity)?.label || "Media");

  const field = "w-full bg-field text-ink text-sm rounded-xl px-3 py-2.5 outline-none focus:ring-1 focus:ring-accent";
  const chip = (on) => `text-xs rounded-full px-3 py-1.5 ${on ? "bg-accent text-app font-semibold" : "bg-field text-soft"}`;
  return (
    <div className="fixed inset-0 bg-black/60 flex items-end md:items-center justify-center z-[80]" onClick={onClose}>
      <div role="dialog" aria-label={tr("Registrar entreno extra")} onClick={(e) => e.stopPropagation()}
        className="bg-panel border border-white/[0.06] w-full max-w-md rounded-t-3xl md:rounded-3xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] max-h-[92dvh] overflow-y-auto">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2 min-w-0">
            {step === "form" && (
              <button type="button" onClick={() => { setStep("choose"); setWatch(null); setErr(""); setOpenRow(null); }} aria-label={tr("Atrás")} className="text-muted -ml-1"><ArrowLeft size={18} /></button>
            )}
            <p className="text-ink text-base font-semibold truncate">{step === "form" ? (watch ? tr("Del reloj") : tr("Anotar a mano")) : tr("Entreno extra")}</p>
          </div>
          <button onClick={onClose} aria-label={tr("Cerrar")} className="text-muted"><X size={20} /></button>
        </div>

        {step === "choose" ? (
          <>
            <p className="text-muted text-sm mb-3">{tr("¿Cómo lo quiere registrar?")}</p>
            <button type="button" onClick={() => setStep("form")} className="w-full flex items-center gap-3 rounded-2xl border border-field-strong px-4 py-4 text-left hover:bg-field/50 mb-2.5">
              <Pencil size={20} className="text-accent shrink-0" />
              <span className="min-w-0"><span className="block text-ink text-sm font-semibold">{tr("Anotar a mano")}</span><span className="block text-muted text-xs">{tr("Tipo, minutos e intensidad")}</span></span>
            </button>
            <label className={`w-full flex items-center gap-3 rounded-2xl border border-field-strong px-4 py-4 cursor-pointer hover:bg-field/50 ${reading ? "opacity-60" : ""}`}>
              <Watch size={20} className="text-accent shrink-0" />
              <span className="min-w-0"><span className="block text-ink text-sm font-semibold">{reading ? tr("Leyendo archivo...") : tr("Subir archivo del reloj")}</span><span className="block text-muted text-xs">{tr("Garmin: .FIT, .GPX, .TCX o .zip")}</span></span>
              <input type="file" accept=".fit,.gpx,.tcx,.zip" className="hidden" onChange={pickFile} disabled={reading} />
            </label>
            <InfoNote className="mt-3" text={tr("En Garmin Connect: abra la actividad → ⚙ → Exportar original (o GPX).")} />
            {err && <p className="text-danger text-xs mt-3">{err}</p>}
          </>
        ) : (
          <>
            {watch && (
              <div className="flex items-start gap-2 bg-accent/10 border border-accent/20 rounded-xl px-3 py-2 mb-3 text-xs">
                <Watch size={14} className="text-accent shrink-0 mt-0.5" />
                <p className="text-soft flex-1 min-w-0">{[distanceText(watch.distanceM), watchSummary({ avg_hr: watch.avgHr, max_hr: watch.maxHr, calories: watch.calories }, tr)].filter(Boolean).join(" · ") || tr("Archivo leído")}</p>
              </div>
            )}
            <div className="space-y-2">
              <Row id="kind" openRow={openRow} onToggle={toggle} icon={KindIcon} text={tr(k.label)}>
                <div className="grid grid-cols-4 gap-1.5">
                  {EXTRA_KINDS.map((x) => {
                    const Icon = KIND_ICON[x.key] || Sparkles;
                    const on = kind === x.key;
                    return (
                      <button key={x.key} type="button" onClick={() => { setKind(x.key); setOpenRow(null); }}
                        className={`rounded-xl py-2.5 px-1 flex flex-col items-center gap-1 text-[11px] leading-tight border ${on ? "border-accent/60 bg-accent/10 text-accent font-semibold" : "border-field text-soft"}`}>
                        <Icon size={18} />{tr(x.key === "gym" ? "Gym" : x.label)}
                      </button>
                    );
                  })}
                </div>
              </Row>
              <Row id="when" openRow={openRow} onToggle={toggle} icon={CalendarDays} text={whenText}>
                <div className="space-y-2.5">
                  <input type="date" value={doneOn} max={today} onChange={(e) => setDoneOn(e.target.value)} className={field} />
                  <div className="flex flex-wrap gap-1.5">
                    {MINUTE_CHIPS.map((m) => <button key={m} type="button" onClick={() => { setMinutes(String(m)); setOpenRow(null); }} className={chip(minutes === String(m))}>{m} min</button>)}
                  </div>
                  <input inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/\D/g, "").slice(0, 3))} placeholder={tr("Otros minutos")} className={field} />
                </div>
              </Row>
              <Row id="intensity" openRow={openRow} onToggle={toggle} icon={Flame} text={intensityText}>
                <div className="flex gap-1.5">
                  {EXTRA_INTENSITY.map((i) => <button key={i.key} type="button" onClick={() => { setIntensity(i.key); setOpenRow(null); }} className={`flex-1 ${chip(intensity === i.key)}`}>{tr(i.label)}</button>)}
                </div>
              </Row>
            </div>
            {showNote ? (
              <textarea autoFocus value={note} maxLength={2000} rows={3} onChange={(e) => setNote(e.target.value)} placeholder={tr("Cómo le fue, distancia, cómo se sintió…")} className={`${field} resize-none mt-3`} />
            ) : (
              <button type="button" onClick={() => setShowNote(true)} className="text-accent text-sm mt-3 flex items-center gap-1"><Plus size={15} /> {tr("Agregar nota")}</button>
            )}
            {err && <p className="text-danger text-xs mt-2">{err}</p>}
            <button onClick={save} disabled={busy} className="w-full mt-4 bg-accent text-app text-sm font-semibold rounded-xl py-3 disabled:opacity-60">{busy ? tr("Guardando...") : tr("Guardar")}</button>
          </>
        )}
      </div>
    </div>
  );
}
