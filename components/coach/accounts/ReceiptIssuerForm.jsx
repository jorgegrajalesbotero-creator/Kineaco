"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useBackClose } from "@/lib/backStack";
import { DOC_TYPES } from "@/lib/receipt";

const field = "w-full bg-field text-ink text-sm rounded-lg px-3 py-2 outline-none focus:ring-1 focus:ring-accent";
const label = "block text-muted text-[11px] mb-1";

// Datos del coach que salen arriba en cada recibo (se llenan una sola vez)
export async function loadIssuer() {
  const { data: u } = await supabase.auth.getUser();
  const uid = u?.user?.id;
  if (!uid) return { issuer: null, missing: false };
  const { data, error } = await supabase.from("coach_receipt_settings").select("*").eq("user_id", uid).maybeSingle();
  return { issuer: data || null, missing: !!error, email: u.user.email || "" };
}

export function ReceiptIssuerSheet({ onClose, onSaved }) {
  useBackClose(true, onClose);
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    loadIssuer().then(({ issuer, missing: m, email }) => {
      setMissing(m);
      setF({ business_name: "", doc_type: "CC", doc_number: "", address: "", city: "Medellín", phone: "", email, footer: "", ...(issuer || {}) });
    });
  }, []);

  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const save = async () => {
    if (!f.business_name.trim()) return alert("Escribí el nombre o la marca que sale en el recibo.");
    setBusy(true);
    const clean = (v) => (String(v || "").trim() || null);
    const { error } = await supabase.from("coach_receipt_settings").upsert({
      business_name: f.business_name.trim().slice(0, 80), doc_type: f.doc_type, doc_number: clean(f.doc_number), address: clean(f.address),
      city: clean(f.city), phone: clean(f.phone), email: clean(f.email), footer: clean(f.footer), updated_at: new Date().toISOString(),
    });
    setBusy(false);
    if (error) return alert("No se pudieron guardar tus datos.");
    onSaved?.();
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-end md:items-center justify-center z-[75]" onClick={onClose}>
      <div role="dialog" aria-label="Datos para el recibo" onClick={(e) => e.stopPropagation()}
        className="bg-deep border border-white/[0.06] w-full max-w-md rounded-t-2xl md:rounded-2xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] md:pb-5 max-h-[92dvh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3 mb-1">
          <p className="text-ink text-base font-semibold">Datos para el recibo</p>
          <button onClick={onClose} aria-label="Cerrar" className="text-muted"><X size={20} /></button>
        </div>
        <p className="text-muted text-xs mb-4">Salen arriba en cada recibo de pago. Se llenan una sola vez.</p>
        {missing ? (
          <p className="text-muted text-sm">Falta correr el SQL del recibo en Supabase.</p>
        ) : !f ? (
          <div className="h-40 rounded-xl bg-card animate-pulse" />
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <label className="col-span-2"><span className={label}>Nombre o marca</span><input value={f.business_name} maxLength={80} onChange={set("business_name")} placeholder="Jorge Grajales · Entrenador" className={field} /></label>
            <label><span className={label}>Documento</span><select value={f.doc_type} onChange={set("doc_type")} className={field}>{DOC_TYPES.map((d) => <option key={d}>{d}</option>)}</select></label>
            <label><span className={label}>Número</span><input value={f.doc_number || ""} maxLength={30} onChange={set("doc_number")} className={field} /></label>
            <label className="col-span-2"><span className={label}>Dirección</span><input value={f.address || ""} maxLength={120} onChange={set("address")} className={field} /></label>
            <label><span className={label}>Ciudad</span><input value={f.city || ""} maxLength={60} onChange={set("city")} className={field} /></label>
            <label><span className={label}>Teléfono</span><input inputMode="tel" value={f.phone || ""} maxLength={25} onChange={set("phone")} className={field} /></label>
            <label className="col-span-2"><span className={label}>Correo</span><input inputMode="email" value={f.email || ""} maxLength={120} onChange={set("email")} className={field} /></label>
            <label className="col-span-2"><span className={label}>Mensaje al pie (opcional)</span><input value={f.footer || ""} maxLength={300} onChange={set("footer")} placeholder="Gracias por entrenar con nosotros." className={field} /></label>
            <button onClick={save} disabled={busy} className="col-span-2 mt-2 bg-accent text-app text-sm font-semibold rounded-xl py-2.5 disabled:opacity-60">{busy ? "Guardando..." : "Guardar"}</button>
          </div>
        )}
      </div>
    </div>
  );
}
