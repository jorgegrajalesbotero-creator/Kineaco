"use client";

import { useEffect, useState } from "react";
import { BellOff, Check, ChevronDown, Flag, Flame, Hourglass, Minus, Pause, Play, Repeat, RotateCcw, SkipForward, SlidersHorizontal, Timer } from "lucide-react";
import { tr } from "@/lib/i18n";
import { vibrate } from "@/lib/alarm";
import { CLOCK_FIELDS, CLOCK_MODES, clockExerciseProgress, clockExercises, formatClock, formatStopwatch, stateAt, visibleFields } from "@/lib/clock";
import {
  addLap, addRestSeconds, addRound, backToProgrammed, clockPhases, elapsedMs as elapsedOf, isRunning, minimizeClock,
  pauseClock, removeRound, resetClock, resumeClock, setClockField, setClockMode, skipPhase, startClock, stopAlarm, switchToPending, useClock,
} from "@/lib/clockStore";
import { ClockField } from "@/components/ui/ClockField";

const MODE_LABELS = { rest: "Descanso", tabata: "Tabata", amrap: "AMRAP", stopwatch: "Cronómetro" };
const MODE_ICONS = { rest: Hourglass, tabata: Flame, amrap: Repeat, stopwatch: Timer };

// Hora actual (fuera del componente: solo se usa en efectos, nunca al dibujar)
const nowMs = () => Date.now();

// Reloj de entrenamiento a pantalla completa. El estado vive en lib/clockStore: al cerrarlo
// el reloj sigue corriendo en la píldora de arriba. Los pitidos y la alarma los maneja ClockHost.
export function WorkoutClock() {
  const s = useClock();
  const { mode, run, rounds, laps, ringing } = s;
  const programmed = s.preset;
  const cfg = s.configs[mode];
  const [now, setNow] = useState(0);
  const [picker, setPicker] = useState(false); // hoja de abajo para elegir el modo
  const running = isRunning(s);
  useEffect(() => {
    setNow(nowMs());
    if (!running) return undefined;
    const id = setInterval(() => setNow(nowMs()), mode === "stopwatch" ? 100 : 200);
    return () => clearInterval(id);
  }, [running, mode, run?.id]);

  const phases = clockPhases(s);
  const elapsedMs = run && now ? elapsedOf(s, now) : 0;
  const st = mode === "stopwatch" ? null : stateAt(phases, elapsedMs);
  const finished = !!st?.done && !!run;
  const isProgrammed = !!programmed && mode === programmed.mode && CLOCK_FIELDS[mode].every((f) => cfg[f.key] === programmed[f.key]);

  const start = () => startClock(); // el pitido de arranque lo hace startClock, dentro del toque
  const changeMode = (m) => { if (m !== mode) setClockMode(m); };
  const setField = (field, value) => setClockField(field, value);
  const skip = () => { if (run && st && !st.done) skipPhase(st.index); };

  // Colores según la fase: trabajo en lima, descanso en azul, preparación en ámbar
  const phaseType = mode === "stopwatch" ? (run ? "work" : null) : finished ? "done" : run ? st.phase.type : null;
  const face = {
    work: "bg-accent text-app",
    rest: "bg-calm text-app",
    setrest: "bg-calm text-app",
    cooldown: "bg-calm text-app",
    prep: "bg-warning text-app",
    done: "bg-card text-ink",
  }[phaseType] || "bg-card text-ink";
  const phaseLabel = {
    work: mode === "amrap" ? tr("¡A trabajar!") : mode === "stopwatch" ? tr("Cronómetro") : tr("Trabajo"),
    rest: tr("Descanso"),
    setrest: tr("Descanso entre series"),
    cooldown: tr("Enfriamiento"),
    prep: tr("Prepárese"),
    done: tr("¡Terminado!"),
  }[phaseType] || tr(MODE_LABELS[mode]);

  let big;
  if (mode === "stopwatch") big = formatStopwatch(elapsedMs);
  else if (!run) big = formatClock((phases.find((p) => p.type === "work") || phases[0])?.dur ?? 0);
  else big = formatClock(st.remaining);

  let sub = "";
  if (mode === "tabata") {
    const total = cfg.rounds;
    const round = run ? (finished ? total : st.phase.type === "prep" ? 1 : st.phase.round) : 1;
    sub = tr("Ciclo {p0} de {p1}", { p0: round, p1: total });
    if (cfg.sets > 1) {
      const set = run ? (finished ? cfg.sets : st.phase.set) : 1;
      sub = `${tr("Serie {p0} de {p1}", { p0: set, p1: cfg.sets })} · ${sub}`;
    }
    if (run && !finished) sub += ` · ${tr("Total")} ${formatClock(st.totalRemaining)}`;
  } else if (mode === "amrap") {
    sub = tr("Rondas: {p0}", { p0: rounds });
  }

  // Ejercicios del bloque (Tabata / AMRAP): cuál toca ahora y cuál sigue
  const exList = mode === "tabata" || mode === "amrap" ? s.exercises : [];
  const { current: exNow, next: exNext } = clockExercises(mode, phases, run ? st : null, exList);
  const nowIdx = exNow ? exList.indexOf(exNow) : -1;
  // Cuenta por serie: cuántas veces lleva cada ejercicio y cuáles ya terminó (solo Tabata)
  const progress = clockExerciseProgress(mode, phases, run ? st : null, exList);

  const lapRows = laps.map((t, i) => ({ n: i + 1, split: t - (laps[i - 1] || 0), total: t })).reverse();
  const secondaryBtn = "h-12 rounded-2xl bg-field text-ink text-sm font-medium flex items-center justify-center gap-1.5 active:scale-[0.97] transition-transform disabled:opacity-40";

  return (
    <div className="fixed inset-0 z-[70] bg-app flex flex-col animate-fade-in" role="dialog" aria-modal="true" aria-label={tr("Reloj")}>
      {/* Arriba solo el modo actual; los modos se eligen en una hoja que sale de abajo */}
      <div className="flex items-center gap-2 px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-2">
        <h2 className="flex-1 min-w-0 text-ink text-lg font-semibold truncate">{tr(MODE_LABELS[mode])}</h2>
        <button onClick={() => setPicker(true)} aria-haspopup="dialog" className="h-10 shrink-0 flex items-center gap-1.5 rounded-full bg-card px-3.5 text-accent text-sm font-medium active:scale-95 transition-transform">
          <SlidersHorizontal size={16} /> {tr("Modo")}
        </button>
        <button onClick={minimizeClock} aria-label={run ? tr("Minimizar (el reloj sigue corriendo)") : tr("Cerrar")} className="w-10 h-10 shrink-0 rounded-full bg-card flex items-center justify-center text-soft">
          <ChevronDown size={20} />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div className="max-w-md mx-auto">
          {/* Se pidió otro reloj mientras este corre: un toque para cambiar */}
          {s.pending && run && (
            <div className="flex items-center gap-2 rounded-xl px-3 py-2.5 mb-4 text-xs bg-warning/15 text-warning">
              <span className="flex-1">{tr("Tiene otro reloj corriendo.")}</span>
              <button onClick={switchToPending} className="font-semibold shrink-0 underline underline-offset-2">{tr("Terminar ese y abrir este")}</button>
            </div>
          )}
          {programmed && (
            <div className={`flex items-center gap-2 rounded-xl px-3 py-2 mb-4 text-xs ${isProgrammed ? "bg-accent/15 text-accent" : "bg-card text-soft"}`}>
              <span className="flex-1">{isProgrammed ? tr("Programado por su coach") : tr("Modificado")}</span>
              {!isProgrammed && !run && (
                <button onClick={backToProgrammed} className="text-accent font-semibold shrink-0">{tr("Volver a lo programado")}</button>
              )}
            </div>
          )}

          {/* Configuración (solo antes de iniciar) */}
          {!run && CLOCK_FIELDS[mode].length > 0 && (
            <div className="grid grid-cols-1 gap-2 mb-4">
              {visibleFields(mode, cfg).map((f) => (
                <ClockField key={`${mode}-${f.key}`} field={f} value={cfg[f.key]} onChange={(v) => setField(f, v)} t={tr} />
              ))}
            </div>
          )}

          {/* Carátula */}
          <div className={`rounded-3xl px-4 py-8 text-center transition-colors duration-300 ${face} ${ringing ? "animate-pulse ring-4 ring-danger" : ""}`} aria-live="polite">
            <p className="text-sm font-semibold uppercase tracking-[0.14em] opacity-80">{phaseLabel}</p>
            <p className="text-[4.5rem] sm:text-[5.5rem] leading-none font-semibold tabular-nums my-3">{big}</p>
            <p className="text-sm opacity-80 min-h-5">{sub}</p>
          </div>

          {ringing && (
            <button onClick={stopAlarm} className="w-full h-16 mt-3 rounded-2xl bg-danger text-app text-lg font-bold flex items-center justify-center gap-2 active:scale-[0.98] transition-transform">
              <BellOff size={22} /> {tr("Apagar alarma")}
            </button>
          )}

          {/* Ejercicio actual (grande y resaltado) y el que sigue */}
          {exList.length > 0 && (exNow || exNext) && (
            <div className="mt-3 space-y-2">
              {exNow && (
                <div className="rounded-2xl bg-accent/15 border border-accent/40 px-4 py-3">
                  <p className="text-accent text-xs font-semibold uppercase tracking-[0.12em]">{tr("Ahora")}</p>
                  <p className="text-accent text-[2rem] font-semibold leading-tight break-words">{exNow.name}</p>
                  {exNow.detail && <p className="text-soft text-sm mt-0.5">{exNow.detail}</p>}
                </div>
              )}
              {exNext && (
                <p className="text-soft text-sm px-1">
                  <span className="text-muted text-xs font-semibold uppercase tracking-wider mr-2">{tr("Sigue")}</span>
                  <span className="text-ink">{exNext.name}</span>{exNext.detail && <span className="text-muted text-xs"> · {exNext.detail}</span>}
                </p>
              )}
            </div>
          )}

          {mode === "amrap" && run && (
            <div className="flex gap-2 mt-3">
              <button onClick={removeRound} disabled={rounds === 0} className={`${secondaryBtn} w-14`} aria-label={tr("Quitar ronda")}><Minus size={18} /></button>
              <button onClick={() => { addRound(); vibrate(40); }} disabled={finished} className="flex-1 h-12 rounded-2xl bg-card border border-accent/40 text-accent text-base font-semibold active:scale-[0.97] transition-transform disabled:opacity-40">
                {tr("+1 ronda")}
              </button>
            </div>
          )}

          {/* Controles */}
          <div className="flex gap-2 mt-3">
            {!run ? (
              <button onClick={start} className="flex-1 h-14 rounded-2xl bg-accent text-app text-base font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-transform">
                <Play size={18} /> {tr("Iniciar")}
              </button>
            ) : finished ? (
              <button onClick={start} className="flex-1 h-14 rounded-2xl bg-accent text-app text-base font-semibold flex items-center justify-center gap-2">
                <RotateCcw size={18} /> {tr("Repetir")}
              </button>
            ) : running ? (
              <button onClick={pauseClock} className="flex-1 h-14 rounded-2xl bg-ink text-app text-base font-semibold flex items-center justify-center gap-2">
                <Pause size={18} /> {tr("Pausar")}
              </button>
            ) : (
              <button onClick={resumeClock} className="flex-1 h-14 rounded-2xl bg-accent text-app text-base font-semibold flex items-center justify-center gap-2">
                <Play size={18} /> {tr("Seguir")}
              </button>
            )}
            {run && (
              <button onClick={resetClock} className={`${secondaryBtn} w-14 h-14!`} aria-label={tr("Reiniciar")}><RotateCcw size={18} /></button>
            )}
          </div>

          {run && !finished && (
            <div className="flex gap-2 mt-2">
              {mode === "rest" && (
                <>
                  <button onClick={() => addRestSeconds(-15)} className={`${secondaryBtn} flex-1`}>−15 s</button>
                  <button onClick={() => addRestSeconds(15)} className={`${secondaryBtn} flex-1`}>+15 s</button>
                </>
              )}
              {mode === "stopwatch" ? (
                <button onClick={() => addLap(elapsedMs)} className={`${secondaryBtn} flex-1`}><Flag size={16} /> {tr("Vuelta")}</button>
              ) : (
                <button onClick={skip} className={`${secondaryBtn} flex-1`}><SkipForward size={16} /> {mode === "rest" ? tr("Saltar") : tr("Siguiente fase")}</button>
              )}
            </div>
          )}

          {exList.length > 0 && (
            <div className="mt-4">
              <p className="text-muted text-xs mb-1.5">
                {tr("Ejercicios")}
                {progress && progress.sets > 1 && ` · ${tr("Serie {p0} de {p1}", { p0: progress.set, p1: progress.sets })}`}
              </p>
              <ol className="bg-card rounded-xl divide-y divide-white/[0.05]">
                {(progress ? progress.items : exList).map((e, i) => (
                  <li
                    key={i}
                    aria-label={progress ? tr("{p0}: {p1} de {p2} veces", { p0: e.name, p1: e.done, p2: e.total }) : undefined}
                    className={`flex items-baseline gap-2 px-4 py-2 text-sm ${e.current || (!progress && i === nowIdx) ? "text-accent font-semibold" : e.complete ? "text-muted" : "text-soft"}`}
                  >
                    <span className="text-muted text-xs w-4 shrink-0">{i + 1}</span>
                    <span className={`flex-1 min-w-0 ${e.complete ? "line-through" : ""}`}>{e.name}{e.detail && <span className="text-muted text-xs font-normal"> · {e.detail}</span>}</span>
                    {progress && (
                      <span className="shrink-0 flex items-center gap-1 text-xs tabular-nums" aria-hidden="true">
                        {e.done}/{e.total}
                        <Check size={13} strokeWidth={3} className={e.complete ? "text-accent" : "text-transparent"} />
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            </div>
          )}

          {mode === "amrap" && finished && (
            <p className="text-center text-ink text-sm mt-4">{tr("Completó {p0} rondas.", { p0: rounds })}</p>
          )}

          {mode === "stopwatch" && lapRows.length > 0 && (
            <div className="bg-card rounded-xl mt-4 divide-y divide-white/[0.05]">
              {lapRows.map((l) => (
                <div key={l.n} className="flex items-center justify-between px-4 py-2.5 text-sm tabular-nums">
                  <span className="text-soft">{tr("Vuelta {p0}", { p0: l.n })}</span>
                  <span className="text-ink font-medium">{formatStopwatch(l.split)}</span>
                  <span className="text-muted text-xs">{formatStopwatch(l.total)}</span>
                </div>
              ))}
            </div>
          )}

        </div>
      </div>

      {picker && (
        <div className="absolute inset-0 z-10 flex flex-col justify-end animate-fade-in">
          <button onClick={() => setPicker(false)} aria-label={tr("Cerrar")} className="absolute inset-0 bg-black/60" />
          <div role="dialog" aria-label={tr("Elija el modo")} className="relative bg-panel border-t border-field rounded-t-3xl px-4 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
            <div className="w-10 h-1 rounded-full bg-field-strong mx-auto mb-4" aria-hidden="true" />
            <div className="grid grid-cols-2 gap-2 max-w-md mx-auto">
              {CLOCK_MODES.map((m) => {
                const Icon = MODE_ICONS[m];
                const on = m === mode;
                return (
                  <button key={m} aria-pressed={on} onClick={() => { changeMode(m); setPicker(false); }}
                    className={`rounded-2xl py-4 flex flex-col items-center gap-1.5 text-sm border transition-colors active:scale-[0.97] ${on ? "bg-accent/15 border-accent/40 text-accent font-semibold" : "bg-card border-transparent text-soft"}`}>
                    <Icon size={22} /> {tr(MODE_LABELS[m])}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
