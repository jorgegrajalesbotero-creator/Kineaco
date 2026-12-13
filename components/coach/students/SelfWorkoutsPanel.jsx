"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { localDateString } from "@/lib/dates";
import { extraSummary, loadExtras, watchSummary } from "@/lib/extraWorkouts";
import { Skeleton } from "@/components/ui/Skeleton";
import { PanelLayout } from "./PanelLayout";

// Entrenos que el alumno registró por su cuenta (correr, bici, partido...). Solo informativo.
export function SelfWorkoutsPanel({ student, onClose }) {
  const [rows, setRows] = useState(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let alive = true;
    loadExtras(supabase, student.id, 100).then((r) => { if (alive) { setRows(r.rows); setMissing(r.missing); } });
    return () => { alive = false; };
  }, [student.id]);

  const [weekAgo] = useState(() => localDateString(new Date(Date.now() - 6 * 86400000)));
  const thisWeek = (rows || []).filter((r) => r.done_on >= weekAgo);
  const minutes = thisWeek.reduce((s, r) => s + (r.minutes || 0), 0);

  return (
    <PanelLayout title="Entrenos por su cuenta" subtitle={student.name} onClose={onClose}>
      {rows === null ? (
        <div className="space-y-2"><Skeleton className="h-14" /><Skeleton className="h-14" /></div>
      ) : missing ? (
        <p className="text-muted text-sm">Falta correr el SQL de entrenos extra en Supabase.</p>
      ) : rows.length === 0 ? (
        <p className="text-muted text-sm">Todavía no ha registrado entrenos extra.</p>
      ) : (
        <>
          <p className="text-soft text-sm mb-4">Últimos 7 días: <span className="text-ink font-semibold">{thisWeek.length}</span> {thisWeek.length === 1 ? "entreno" : "entrenos"}{minutes ? ` · ${minutes} min` : ""}</p>
          <div className="space-y-2">
            {rows.map((r) => (
              <div key={r.id} className="bg-card rounded-xl px-4 py-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-ink text-sm font-medium">{extraSummary(r)}</p>
                  <p className="text-muted text-xs shrink-0">{new Date(`${r.done_on}T12:00:00`).toLocaleDateString("es-CO", { weekday: "short", day: "numeric", month: "short" })}</p>
                </div>
                {watchSummary(r) && <p className="text-soft text-xs mt-1">{watchSummary(r)}{r.source === "archivo" ? " · del reloj" : ""}</p>}
                {r.note && <p className="text-soft text-xs mt-1 whitespace-pre-wrap break-words">{r.note}</p>}
              </div>
            ))}
          </div>
        </>
      )}
    </PanelLayout>
  );
}
