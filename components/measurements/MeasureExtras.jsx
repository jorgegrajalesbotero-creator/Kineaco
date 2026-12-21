"use client";

import { useEffect, useState } from "react";
import { Download, Plus, Target, X } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { plain } from "@/lib/measurements";
import { GOAL_FIELDS, fieldValue, goalField, goalProgress, nearestPhotoSet } from "@/lib/measureExtras";
import { buildMeasurePdf, measurePdfName } from "@/lib/measurePdf";
import { shareOrDownload } from "@/lib/receipt";

const fmt = (v) => (v == null ? "—" : Number(v).toFixed(1).replace(/\.0$/, ""));
const card = "rounded-2xl bg-card border border-white/[0.06] p-4";
const inputCls = "w-full bg-field text-ink text-sm rounded-lg px-3 py-2 outline-none focus:ring-1 focus:ring-accent";

export async function loadGoals(userId) {
  const { data, error } = await supabase.from("student_measure_goals").select("*").eq("user_id", userId);
  return error ? null : data || [];
}

// Metas por medida, con su avance desde el valor de partida hasta la meta
export function MeasureGoals({ userId, rows, sex, goals, onChange, t = plain }) {
  const [adding, setAdding] = useState(false);
  const [field, setField] = useState("waist_cm");
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  if (goals === null) return null; // falta el SQL
  const latest = rows[0];
  const oldest = rows[rows.length - 1];
  const used = new Set(goals.map((g) => g.field));
  const free = GOAL_FIELDS.filter((f) => !used.has(f.key));

  const save = async () => {
    const v = Number(String(target).replace(",", "."));
    if (!v || v <= 0 || v >= 1000) return alert(t("Escriba la meta (un número)."));
    setBusy(true);
    const start = fieldValue(field, latest, sex);
    const { error } = await supabase.from("student_measure_goals").upsert({ user_id: userId, field, target: v, start_value: start, updated_at: new Date().toISOString() });
    setBusy(false);
    if (error) return alert(t("No se pudo guardar la meta."));
    setAdding(false);
    setTarget("");
    onChange?.();
  };
  const remove = async (g) => {
    if (!confirm(t("¿Quitar esta meta?"))) return;
    const { error } = await supabase.from("student_measure_goals").delete().eq("user_id", userId).eq("field", g.field);
    if (error) return alert(t("No se pudo quitar la meta."));
    onChange?.();
  };

  return (
    <div className={card}>
      <div className="flex items-center justify-between gap-2 mb-2">
        <p className="text-muted text-[11px] font-medium uppercase tracking-[0.14em] flex items-center gap-1.5"><Target size={13} className="text-accent" /> {t("Metas")}</p>
        {!adding && free.length > 0 && (
          <button onClick={() => { setAdding(true); setField(free[0].key); }} className="text-accent text-xs font-medium flex items-center gap-1"><Plus size={13} /> {t("Meta")}</button>
        )}
      </div>
      {goals.length === 0 && !adding && <p className="text-muted text-xs">{t("Ponga una meta (por ejemplo, cintura 80 cm) y vea cuánto le falta.")}</p>}
      <div className="space-y-3">
        {goals.map((g) => {
          const f = goalField(g.field);
          if (!f) return null;
          const current = fieldValue(g.field, latest, sex);
          const start = g.start_value ?? fieldValue(g.field, oldest, sex);
          const pr = goalProgress({ start, current, target: g.target });
          return (
            <div key={g.field}>
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="text-ink">{t(f.label)}</span>
                <span className="text-soft text-xs tabular-nums">
                  {fmt(current)} → {fmt(g.target)} {f.unit}
                  <button onClick={() => remove(g)} aria-label={t("Quitar")} className="ml-2 align-middle text-muted hover:text-danger"><X size={12} /></button>
                </span>
              </div>
              <div className="h-2 rounded-full bg-field mt-1 overflow-hidden"><div className="h-full bg-accent rounded-full" style={{ width: `${pr.pct ?? 0}%` }} /></div>
              <p className={`text-[11px] mt-0.5 ${pr.done ? "text-accent font-semibold" : "text-muted"}`}>
                {pr.done ? t("¡Meta lograda!") : pr.left != null ? t("Faltan {p0} {p1}", { p0: fmt(Math.abs(pr.left)), p1: f.unit }) : t("Falta medir")}
              </p>
            </div>
          );
        })}
      </div>
      {adding && (
        <div className="grid grid-cols-[1fr_90px] gap-2 mt-3">
          <select value={field} onChange={(e) => setField(e.target.value)} className={inputCls}>
            {free.map((f) => <option key={f.key} value={f.key}>{t(f.label)} ({f.unit})</option>)}
          </select>
          <input inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value.replace(/[^\d.,]/g, "").slice(0, 6))} placeholder={fmt(fieldValue(field, latest, sex))} className={inputCls} />
          <button onClick={save} disabled={busy} className="bg-accent text-app text-sm font-semibold rounded-xl py-2 disabled:opacity-60">{busy ? t("Guardando...") : t("Guardar meta")}</button>
          <button onClick={() => setAdding(false)} className="bg-field text-soft text-sm rounded-xl py-2">{t("Cancelar")}</button>
        </div>
      )}
    </div>
  );
}

// Fotos de las dos fechas, lado a lado (la sesión de fotos más cercana a cada medición)
export function PhotoCompare({ userId, m, prev, t = plain, locale = "es-CO" }) {
  const [sets, setSets] = useState(null);
  const [urls, setUrls] = useState({});
  const [angle, setAngle] = useState("frente");

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data } = await supabase.from("progress_photo_sets").select("id, taken_on, progress_photos(id, angle, storage_path)").eq("user_id", userId).order("taken_on", { ascending: false });
      if (!alive) return;
      setSets(data || []);
    })();
    return () => { alive = false; };
  }, [userId]);

  const a = sets && prev ? nearestPhotoSet(sets, m.measured_on) : null;
  const b = sets && prev ? nearestPhotoSet(sets, prev.measured_on) : null;
  const pairKey = `${a?.id}|${b?.id}`;
  useEffect(() => {
    if (!a || !b || a.id === b.id) return;
    let alive = true;
    const paths = [...(a.progress_photos || []), ...(b.progress_photos || [])].map((p) => p.storage_path);
    supabase.storage.from("progress-photos").createSignedUrls(paths, 3600).then(({ data }) => {
      if (!alive) return;
      const map = {};
      (data || []).forEach((u) => { if (u.signedUrl) map[u.path] = u.signedUrl; });
      setUrls(map);
    });
    return () => { alive = false; };
  }, [pairKey]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!a || !b || a.id === b.id) return null;
  const angles = ["frente", "perfil", "espalda"].filter((k) => a.progress_photos.some((p) => p.angle === k) && b.progress_photos.some((p) => p.angle === k));
  if (!angles.length) return null;
  const ang = angles.includes(angle) ? angle : angles[0];
  const photo = (s) => urls[s.progress_photos.find((p) => p.angle === ang)?.storage_path];
  const label = (s) => new Date(`${s.taken_on}T12:00:00`).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });
  const angleName = { frente: "Frente", perfil: "Perfil", espalda: "Espalda" };

  return (
    <div className={card}>
      <div className="flex items-center justify-between gap-2 mb-2">
        <p className="text-muted text-[11px] font-medium uppercase tracking-[0.14em]">{t("Fotos")}</p>
        {angles.length > 1 && (
          <div className="flex gap-1">
            {angles.map((k) => <button key={k} onClick={() => setAngle(k)} className={`text-[11px] rounded-full px-2.5 py-1 ${ang === k ? "bg-accent text-app font-semibold" : "bg-field text-soft"}`}>{t(angleName[k])}</button>)}
          </div>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {[b, a].map((s) => (
          <figure key={s.id} className="min-w-0">
            <div className="aspect-[3/4] rounded-xl bg-field overflow-hidden">
              {photo(s) && <img src={photo(s)} alt="" className="w-full h-full object-cover" />}
            </div>
            <figcaption className="text-muted text-[11px] text-center mt-1">{label(s)}</figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}

// Botón «Informe de medidas» (PDF): en el celular se comparte, en el computador se descarga
export function MeasureReportButton({ studentName, m, prev, goals, firstRow, sex, t = plain }) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const blob = buildMeasurePdf({ studentName, m, prev, goals: goals || [], firstRow, sex, t });
      await shareOrDownload(blob, measurePdfName(studentName, m.measured_on), t("Informe de medidas"));
    } catch {
      alert(t("No se pudo hacer el informe."));
    }
    setBusy(false);
  };
  return (
    <button onClick={run} disabled={busy} className="w-full flex items-center justify-center gap-2 bg-card border border-white/[0.06] text-ink text-sm rounded-2xl py-3 disabled:opacity-60">
      <Download size={15} className="text-accent" /> {busy ? t("Preparando...") : t("Informe de medidas (PDF)")}
    </button>
  );
}
