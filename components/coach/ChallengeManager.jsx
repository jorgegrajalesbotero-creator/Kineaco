"use client";

import { useEffect, useState } from "react";
import { Pencil, Plus, Trash2, Trophy } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { localDateString } from "@/lib/dates";
import { cleanInt } from "@/lib/numbers";
import { Select } from "@/components/ui/Select";
import { CHALLENGE_KINDS, challengeUnit } from "@/lib/community";

const endOfMonth = () => { const d = new Date(); return localDateString(new Date(d.getFullYear(), d.getMonth() + 1, 0)); };
const empty = () => ({ id: null, title: "", description: "", kind: "entrenos", target: "", start: localDateString(), end: endOfMonth() });

// Coach: crear, editar y borrar los retos grupales de su comunidad (se usa en el panel y en su vista de alumno).
// La descripción no tiene límite: en la comunidad se ve recortada con «Ver más».
export function ChallengeManager({ onChange }) {
  const [list, setList] = useState(null);
  const [missing, setMissing] = useState(false);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);

  async function load() {
    const { data, error } = await supabase.from("community_challenges").select("*").order("end_date", { ascending: false });
    setMissing(!!error);
    setList(data || []);
  }
  useEffect(() => { load(); }, []);

  const save = async () => {
    if (!form.title.trim()) return alert("Escribí el nombre del reto.");
    if (!(Number(form.target) > 0)) return alert("Escribí la meta (un número mayor que 0).");
    if (!form.start || !form.end || form.end < form.start) return alert("Revisá las fechas.");
    setSaving(true);
    const row = { title: form.title.trim(), description: form.description.trim() || null, kind: form.kind, target: Number(form.target), start_date: form.start, end_date: form.end };
    const { error } = form.id
      ? await supabase.from("community_challenges").update(row).eq("id", form.id)
      : await supabase.from("community_challenges").insert(row);
    setSaving(false);
    if (error) return alert(form.kind === "checkins" || form.kind === "records" || form.description.trim()
      ? "No se pudo guardar el reto. Si es la primera vez con descripción o con check-ins/récords, falta correr el SQL nuevo en Supabase."
      : "No se pudo guardar el reto.");
    setForm(null);
    await load();
    onChange?.();
  };

  const edit = (c) => setForm({ id: c.id, title: c.title || "", description: c.description || "", kind: c.kind, target: String(c.target), start: c.start_date, end: c.end_date });

  const remove = async (c) => {
    if (!confirm(`¿Eliminar el reto «${c.title}»?`)) return;
    const { error } = await supabase.from("community_challenges").delete().eq("id", c.id);
    if (error) return alert("No se pudo eliminar.");
    await load();
    onChange?.();
  };

  const field = "w-full bg-field text-ink text-sm rounded-lg px-3 py-2 outline-none focus:ring-1 focus:ring-accent";

  if (missing) return <p className="text-warning text-sm bg-card rounded-xl p-4">Falta correr el SQL de la comunidad en Supabase.</p>;

  return (
    <div className="bg-card rounded-2xl p-4">
      <div className="flex items-center justify-between gap-2 mb-3">
        <p className="text-ink text-sm font-medium flex items-center gap-1.5"><Trophy size={15} className="text-accent" /> Mis retos grupales</p>
        {!form && (
          <button onClick={() => setForm(empty())} className="bg-accent text-app text-xs font-semibold rounded-lg px-3 py-2 flex items-center gap-1.5">
            <Plus size={13} /> Nuevo reto
          </button>
        )}
      </div>
      {form && (
        <div className="bg-deep border border-field rounded-xl p-3 mb-3 grid grid-cols-2 gap-2">
          <input value={form.title} maxLength={80} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Nombre. Ej: Diciembre sin excusas" className={`${field} col-span-2`} />
          <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={4}
            placeholder="Descripción (opcional y sin límite): de qué se trata, cómo se suma, qué se gana…"
            className={`${field} col-span-2 resize-y min-h-[96px]`} />
          <label className="block"><span className="text-muted text-[11px]">Qué se cuenta</span>
            <Select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })} className="w-full">
              {CHALLENGE_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
            </Select>
          </label>
          <label className="block"><span className="text-muted text-[11px]">Meta entre todos</span>
            <input inputMode="numeric" value={form.target} onChange={(e) => setForm({ ...form, target: cleanInt(e.target.value).slice(0, 6) })} placeholder="300" className={field} />
          </label>
          <label className="block"><span className="text-muted text-[11px]">Desde</span><input type="date" value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} className={field} /></label>
          <label className="block"><span className="text-muted text-[11px]">Hasta</span><input type="date" value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} className={field} /></label>
          <div className="col-span-2 flex gap-2">
            <button onClick={save} disabled={saving} className="bg-accent text-app text-xs font-semibold rounded-lg px-4 py-2 disabled:opacity-60">{saving ? "Guardando..." : form.id ? "Guardar cambios" : "Crear reto"}</button>
            <button onClick={() => setForm(null)} className="text-soft text-xs px-3">Cancelar</button>
          </div>
        </div>
      )}
      {list === null ? null : list.length === 0 ? (
        <p className="text-muted text-xs">Todavía no hay retos. Un reto es una meta común: todos suman, vos también.</p>
      ) : (
        <div className="space-y-1.5">
          {list.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-2 text-xs">
              <span className="text-ink truncate">{c.title} <span className="text-muted">· meta {c.target} {challengeUnit(c.kind, c.target)} · {c.start_date} → {c.end_date}</span></span>
              <span className="flex items-center gap-2 shrink-0">
                <button onClick={() => edit(c)} aria-label="Editar reto" className="text-soft hover:text-accent"><Pencil size={13} /></button>
                <button onClick={() => remove(c)} aria-label="Eliminar reto" className="text-soft hover:text-danger"><Trash2 size={13} /></button>
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
