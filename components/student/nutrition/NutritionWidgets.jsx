"use client";

import { useState } from "react";
import { CheckCircle2, Circle, Droplet, GlassWater, X } from "lucide-react";
import { appLocale, dayLetters, tr } from "@/lib/i18n";
import { dayStatus, GLASS_ML, pctOf } from "@/lib/nutrition";

const fmt = (n) => Number(n || 0).toLocaleString(appLocale(), { maximumFractionDigits: 0 });
const liters = (ml) => (Number(ml || 0) / 1000).toLocaleString(appLocale(), { maximumFractionDigits: 1 });

function MacroBar({ label, value, target, color }) {
  return (
    <div>
      <div className="flex justify-between text-xs mb-1">
        <span className="text-ink">{label}</span>
        <span className="text-soft">{fmt(value)}{target ? ` / ${fmt(target)}` : ""} g</span>
      </div>
      <div className="h-1.5 rounded-full bg-field overflow-hidden">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${target ? pctOf(value, target) : 0}%` }} />
      </div>
    </div>
  );
}

// Calorías del día y barras de proteína, carbohidratos y grasas.
export function MacroSummary({ totals, targets, showCarbsFat }) {
  const left = targets.calories ? targets.calories - totals.calories : null;
  return (
    <div className="bg-card rounded-2xl px-4 py-3 mb-3">
      <p className="text-muted text-[10px] uppercase tracking-wider">{tr("Calorías")}</p>
      <p className="text-accent text-xl font-semibold">
        {fmt(totals.calories)}
        <span className="text-soft text-xs font-normal">
          {targets.calories ? ` / ${fmt(targets.calories)} ${tr("kcal")}` : ` ${tr("kcal")}`}
          {left != null && totals.calories > 0 && (left >= 0 ? ` · ${tr("faltan {p0}", { p0: fmt(left) })}` : ` · ${tr("{p0} de más", { p0: fmt(-left) })}`)}
        </span>
      </p>
      <div className="mt-3 space-y-2">
        <MacroBar label={tr("Proteína")} value={totals.protein} target={targets.protein} color="bg-accent" />
        {showCarbsFat && <MacroBar label={tr("Carbohidratos")} value={totals.carbs} target={targets.carbs} color="bg-warning" />}
        {showCarbsFat && <MacroBar label={tr("Grasas")} value={totals.fat} target={targets.fat} color="bg-calm" />}
      </div>
    </div>
  );
}

const STATUS_COLOR = { ok: "bg-accent", under: "bg-accent/40", over: "bg-warning", none: "bg-field" };

// Barras de calorías de los últimos 7 días con la meta como línea punteada.
export function WeekChart({ series, target, selectedDate, onPick }) {
  const max = Math.max(target ? target * 1.25 : 0, ...series.map((d) => d.kcal), 1);
  const letters = dayLetters();
  const H = 72;
  return (
    <div className="bg-card rounded-2xl px-4 py-3 mb-3">
      <p className="text-muted text-[10px] uppercase tracking-wider mb-2">
        {tr("Últimos 7 días")}{target ? ` · ${tr("línea = su meta")}` : ""}
      </p>
      <div className="relative flex items-end gap-2 border-b border-field" style={{ height: H }}>
        {target ? <div className="absolute left-0 right-0 border-t border-dashed border-soft/60" style={{ bottom: (target / max) * H }} /> : null}
        {series.map((d) => {
          const st = d.logged ? dayStatus(d.kcal, target) : "none";
          const h = st === "none" ? 6 : Math.max(6, Math.round((d.kcal / max) * H));
          return (
            <button
              key={d.date}
              onClick={() => onPick?.(d.date)}
              aria-label={`${d.date}: ${fmt(d.kcal)} ${tr("kcal")}`}
              className={`flex-1 rounded-t ${STATUS_COLOR[st]} ${d.date === selectedDate ? "ring-1 ring-ink" : ""}`}
              style={{ height: h }}
            />
          );
        })}
      </div>
      <div className="flex gap-2 mt-1">
        {series.map((d, i) => {
          const wd = (new Date(d.date + "T12:00:00").getDay() + 6) % 7;
          return (
            <span key={d.date} className={`flex-1 text-center text-[10px] ${d.date === selectedDate ? "text-ink" : "text-muted"}`}>
              {i === series.length - 1 ? tr("Hoy") : letters[wd]}
            </span>
          );
        })}
      </div>
    </div>
  );
}

// Agua: un toque llena un vaso más; tocar el último vaso lleno lo quita.
export function WaterCard({ ml, target, onChange }) {
  const glasses = Math.max(1, Math.round(target / GLASS_ML));
  const filled = Math.round((ml || 0) / GLASS_ML);
  const total = Math.max(glasses, filled);
  return (
    <div className="bg-card rounded-2xl px-4 py-3 mb-3">
      <div className="flex justify-between items-center text-sm">
        <span className="text-ink flex items-center gap-1.5"><Droplet size={14} className="text-calm" />{tr("Agua")}</span>
        <span className="text-soft text-xs">{liters(ml)} / {liters(target)} L</span>
      </div>
      <div className="flex flex-wrap gap-1.5 mt-2">
        {Array.from({ length: total }, (_, i) => (
          <button
            key={i}
            onClick={() => onChange(i + 1 === filled ? i * GLASS_ML : (i + 1) * GLASS_ML)}
            aria-label={tr("Vaso {p0}", { p0: i + 1 })}
            className={`w-8 h-8 rounded-lg flex items-center justify-center ${i < filled ? "bg-calm/20 text-calm" : "bg-field text-muted"}`}
          >
            <GlassWater size={16} />
          </button>
        ))}
      </div>
      <p className="text-muted text-[10px] mt-1.5">{tr("Un toque = un vaso de 250 ml")}</p>
    </div>
  );
}

// Hábitos del día con su racha.
export function HabitsCard({ habits, done, streak, onToggle }) {
  const count = habits.filter((h) => done.has(h.id)).length;
  return (
    <div className="bg-card rounded-2xl px-4 py-3 mb-3">
      <div className="flex justify-between text-sm mb-2">
        <span className="text-ink">{tr("Hábitos del día")}</span>
        <span className="text-soft text-xs">{tr("{p0} de {p1}", { p0: count, p1: habits.length })}</span>
      </div>
      <div className="space-y-1">
        {habits.map((h) => {
          const on = done.has(h.id);
          return (
            <button key={h.id} onClick={() => onToggle(h.id, !on)} aria-pressed={on} className="w-full flex items-center gap-2 py-1 text-left">
              {on ? <CheckCircle2 size={17} className="text-accent shrink-0" /> : <Circle size={17} className="text-muted shrink-0" />}
              <span className={`text-sm ${on ? "text-ink" : "text-soft"}`}>{h.label}</span>
            </button>
          );
        })}
      </div>
      {streak > 0 && <p className="text-muted text-[10px] mt-2">{streak === 1 ? tr("Racha: 1 día") : tr("Racha: {p0} días seguidos", { p0: streak })}</p>}
    </div>
  );
}

// Miniatura de la foto de una comida; al tocarla se ve grande.
export function MealThumb({ url }) {
  const [open, setOpen] = useState(false);
  if (!url) return null;
  return (
    <>
      <button onClick={() => setOpen(true)} className="w-11 h-11 rounded-lg overflow-hidden bg-field shrink-0" aria-label={tr("Ver foto")}>
        <img src={url} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
      </button>
      {open && (
        <div className="fixed inset-0 z-50 bg-night/90 flex items-center justify-center p-4" onClick={() => setOpen(false)}>
            <img src={url} alt="" className="max-w-full max-h-full rounded-xl" />
          <button className="absolute top-4 right-4 text-ink" aria-label={tr("Cerrar")}><X size={24} /></button>
        </div>
      )}
    </>
  );
}
