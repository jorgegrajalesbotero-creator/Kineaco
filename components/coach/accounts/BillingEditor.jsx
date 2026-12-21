"use client";

import { useEffect, useState } from "react";
import { FileText, MessageCircle, Pencil, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { CURRENCIES, PAY_METHODS, coverage, formatMoney, methodLabel, payStatus, reminderText, statusLabel, waLink, ymd } from "@/lib/payments";
import { buildReceiptPdf, issuerReady, receiptFileName, receiptNumber, shareOrDownload } from "@/lib/receipt";
import { ReceiptIssuerSheet, loadIssuer } from "./ReceiptIssuerForm";

export const PLAN_PRESETS = [
  { plan: "Plan completo", price: 320000 },
  { plan: "App Kineaco", price: 100000 },
];
const field = "w-full bg-field text-ink text-sm rounded-lg px-3 py-2 outline-none focus:ring-1 focus:ring-accent";
const label = "block text-muted text-[11px] mb-1";
export const STATUS_STYLE = {
  vencido: "bg-danger/15 text-danger",
  pronto: "bg-accent/15 text-accent",
  al_dia: "bg-field text-soft",
  sin_fecha: "bg-field text-muted",
};
const fmtDay = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" }) : "—");
const cleanMoney = (v) => String(v).replace(/[^\d]/g, "").slice(0, 9);

// Cobro de un alumno: su ficha (plan, valor, medio, WhatsApp), registrar pagos y el historial.
// student = { id, full_name, access_until }. onChanged() avisa para recargar (cambia el vencimiento).
export function BillingEditor({ student, onChanged }) {
  const [today] = useState(() => ymd(new Date()));
  const [billing, setBilling] = useState(null);
  const [payments, setPayments] = useState(null);
  const [accessUntil, setAccessUntil] = useState(student.access_until || null);
  const [missing, setMissing] = useState(false);
  const [editingFicha, setEditingFicha] = useState(false);
  const [paying, setPaying] = useState(false);
  const [editPay, setEditPay] = useState(null);
  const [issuerOpen, setIssuerOpen] = useState(false);
  const [receiptBusy, setReceiptBusy] = useState(null);

  // Recibo de pago en PDF: en el celular se comparte (WhatsApp, correo…); en el computador se descarga
  const makeReceipt = async (p) => {
    setReceiptBusy(p.id);
    try {
      const { issuer, missing: m } = await loadIssuer();
      if (m) return alert("Falta correr el SQL del recibo en Supabase.");
      if (!issuerReady(issuer)) { setIssuerOpen(true); return; }
      const st = { name: student.full_name, doc_id: billing?.doc_id, address: billing?.address, city: billing?.city, phone: billing?.phone, email: billing?.email };
      const blob = buildReceiptPdf({ issuer, student: st, payment: p });
      await shareOrDownload(blob, receiptFileName(p, student.full_name), `Recibo de pago N.º ${receiptNumber(p.receipt_no)}`);
    } catch {
      alert("No se pudo hacer el recibo.");
    } finally {
      setReceiptBusy(null);
    }
  };

  async function load() {
    const [b, p, a] = await Promise.all([
      supabase.from("student_billing").select("*").eq("user_id", student.id).maybeSingle(),
      supabase.from("student_payments").select("*").eq("user_id", student.id).order("paid_on", { ascending: false }).order("created_at", { ascending: false }),
      supabase.from("profiles").select("access_until").eq("id", student.id).maybeSingle(),
    ]);
    if (b.error || p.error) { setMissing(true); setPayments([]); return; }
    setBilling(b.data || null);
    setPayments(p.data || []);
    setAccessUntil(a.data?.access_until ?? null);
    if (!b.data) setEditingFicha(true);
  }
  useEffect(() => { load(); }, [student.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (missing) return <p className="text-muted text-sm">Falta correr el SQL de cuentas en Supabase.</p>;
  if (payments === null) return <div className="h-24 rounded-2xl bg-card animate-pulse" />;

  const st = payStatus(accessUntil, today);
  const remind = billing?.phone ? waLink(billing.phone, reminderText({ name: student.full_name, plan: billing.plan, price: billing.price, currency: billing.currency, until: accessUntil })) : "";
  const afterSave = async () => { await load(); onChanged?.(); };

  return (
    <div className="space-y-4">
      <div className="bg-card rounded-2xl p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-muted text-[11px]">Vence</p>
            <p className="text-ink text-lg font-semibold">{fmtDay(accessUntil)}</p>
            <span className={`inline-block mt-1 text-[11px] font-semibold rounded-full px-2.5 py-0.5 ${STATUS_STYLE[st.key]}`}>{statusLabel(st)}</span>
          </div>
          {billing && (
            <div className="text-right">
              <p className="text-muted text-[11px]">{billing.plan}</p>
              <p className="text-accent text-lg font-semibold">{formatMoney(billing.price, billing.currency)}</p>
              <p className="text-muted text-[11px]">al mes · {methodLabel(billing.method)}</p>
            </div>
          )}
        </div>
        {billing && billing.active === false && <p className="text-muted text-xs mt-2">Ficha pausada: no cuenta en «por cobrar».</p>}
        <div className="flex flex-wrap gap-2 mt-4">
          <button onClick={() => { setPaying(true); setEditPay(null); }} className="flex-1 min-w-[140px] bg-accent text-app text-sm font-semibold rounded-xl py-2.5 flex items-center justify-center gap-1.5"><Plus size={15} /> Registrar pago</button>
          {remind ? (
            <a href={remind} target="_blank" rel="noopener noreferrer" className="flex-1 min-w-[140px] bg-field text-ink text-sm rounded-xl py-2.5 flex items-center justify-center gap-1.5"><MessageCircle size={15} className="text-accent" /> Recordar por WhatsApp</a>
          ) : (
            <button onClick={() => setEditingFicha(true)} className="flex-1 min-w-[140px] bg-field text-soft text-sm rounded-xl py-2.5">Agregar WhatsApp</button>
          )}
          {billing && !editingFicha && <button onClick={() => setEditingFicha(true)} className="bg-field text-soft text-sm rounded-xl px-3 py-2.5 flex items-center gap-1.5"><Pencil size={14} /> Ficha</button>}
        </div>
      </div>

      {issuerOpen && <ReceiptIssuerSheet onClose={() => setIssuerOpen(false)} />}
      {editingFicha && <FichaForm student={student} billing={billing} onCancel={billing ? () => setEditingFicha(false) : null} onSaved={async () => { setEditingFicha(false); await afterSave(); }} />}
      {(paying || editPay) && (
        <PaymentForm student={student} billing={billing} accessUntil={accessUntil} payment={editPay}
          onCancel={() => { setPaying(false); setEditPay(null); }}
          onSaved={async () => { setPaying(false); setEditPay(null); await afterSave(); }} />
      )}

      <div>
        <p className="text-muted text-[11px] uppercase tracking-[0.14em] mb-2">Pagos ({payments.length})</p>
        {payments.length === 0 ? (
          <p className="text-muted text-sm bg-card rounded-2xl p-4">Todavía no hay pagos registrados.</p>
        ) : (
          <div className="bg-card rounded-2xl divide-y divide-field">
            {payments.map((p) => (
              <div key={p.id} className="flex items-center gap-3 px-4 py-3">
                <div className="flex-1 min-w-0">
                  <p className="text-ink text-sm font-medium">{formatMoney(p.amount, p.currency)} <span className="text-muted font-normal">· {methodLabel(p.method)}</span></p>
                  <p className="text-muted text-[11px] truncate">
                    {fmtDay(p.paid_on)} · {p.months} {p.months === 1 ? "mes" : "meses"}{p.covers_to ? ` · hasta ${fmtDay(p.covers_to)}` : ""}{p.plan ? ` · ${p.plan}` : ""}
                  </p>
                  {p.note && <p className="text-soft text-[11px] mt-0.5 break-words">{p.note}</p>}
                </div>
                <button onClick={() => makeReceipt(p)} disabled={receiptBusy === p.id} aria-label="Recibo de pago" title="Recibo de pago" className="w-8 h-8 rounded-lg text-accent hover:bg-field flex items-center justify-center disabled:opacity-50"><FileText size={15} /></button>
                <button onClick={() => { setEditPay(p); setPaying(false); }} aria-label="Editar pago" className="w-8 h-8 rounded-lg text-soft hover:text-ink flex items-center justify-center"><Pencil size={14} /></button>
                <button onClick={async () => {
                  if (!confirm(`¿Borrar el pago de ${formatMoney(p.amount, p.currency)} del ${fmtDay(p.paid_on)}? Si es el último, el vencimiento vuelve a como estaba antes.`)) return;
                  const { error } = await supabase.rpc("kin_delete_payment", { p_id: p.id });
                  if (error) return alert("No se pudo borrar el pago.");
                  afterSave();
                }} aria-label="Borrar pago" className="w-8 h-8 rounded-lg text-soft hover:text-danger flex items-center justify-center"><Trash2 size={14} /></button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function FichaForm({ student, billing, onCancel, onSaved }) {
  const [plan, setPlan] = useState(billing?.plan || PLAN_PRESETS[0].plan);
  const [price, setPrice] = useState(String(billing?.price ?? PLAN_PRESETS[0].price));
  const [currency, setCurrency] = useState(billing?.currency || "COP");
  const [method, setMethod] = useState(billing?.method || "bancolombia");
  const [phone, setPhone] = useState(billing?.phone || "");
  const [note, setNote] = useState(billing?.note || "");
  const [active, setActive] = useState(billing?.active !== false);
  const [docId, setDocId] = useState(billing?.doc_id || "");
  const [address, setAddress] = useState(billing?.address || "");
  const [city, setCity] = useState(billing?.city || "");
  const [email, setEmail] = useState(billing?.email || "");
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!plan.trim()) return alert("Escribí el nombre del plan.");
    setBusy(true);
    const { error } = await supabase.from("student_billing").upsert({
      user_id: student.id, plan: plan.trim().slice(0, 60), price: Number(price) || 0, currency, method,
      phone: phone.trim() || null, note: note.trim() || null, active, updated_at: new Date().toISOString(),
      doc_id: docId.trim() || null, address: address.trim() || null, city: city.trim() || null, email: email.trim() || null,
    });
    setBusy(false);
    if (error) return alert("No se pudo guardar la ficha.");
    onSaved();
  };

  return (
    <div className="bg-card rounded-2xl p-4 space-y-3">
      <p className="text-ink text-sm font-semibold">Ficha de cobro</p>
      <div className="flex flex-wrap gap-1.5">
        {PLAN_PRESETS.map((x) => (
          <button key={x.plan} type="button" onClick={() => { setPlan(x.plan); setPrice(String(x.price)); }}
            className={`text-xs rounded-full px-3 py-1.5 ${plan === x.plan ? "bg-accent text-app font-semibold" : "bg-field text-soft"}`}>{x.plan} · {formatMoney(x.price)}</button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="col-span-2"><span className={label}>Plan</span><input value={plan} maxLength={60} onChange={(e) => setPlan(e.target.value)} className={field} /></label>
        <label><span className={label}>Valor al mes</span><input inputMode="numeric" value={price} onChange={(e) => setPrice(cleanMoney(e.target.value))} className={field} /></label>
        <label><span className={label}>Moneda</span><select value={currency} onChange={(e) => setCurrency(e.target.value)} className={field}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label><span className={label}>Medio de pago</span><select value={method} onChange={(e) => setMethod(e.target.value)} className={field}>{PAY_METHODS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}</select></label>
        <label><span className={label}>WhatsApp</span><input inputMode="tel" value={phone} maxLength={25} onChange={(e) => setPhone(e.target.value)} placeholder="300 123 4567" className={field} /></label>
        <p className="col-span-2 text-muted text-[11px] mt-1">Para el recibo (opcional)</p>
        <label><span className={label}>Cédula</span><input inputMode="numeric" value={docId} maxLength={30} onChange={(e) => setDocId(e.target.value)} className={field} /></label>
        <label><span className={label}>Ciudad</span><input value={city} maxLength={60} onChange={(e) => setCity(e.target.value)} placeholder="Medellín" className={field} /></label>
        <label className="col-span-2"><span className={label}>Dirección</span><input value={address} maxLength={120} onChange={(e) => setAddress(e.target.value)} className={field} /></label>
        <label className="col-span-2"><span className={label}>Correo</span><input inputMode="email" value={email} maxLength={120} onChange={(e) => setEmail(e.target.value)} className={field} /></label>
        <label className="col-span-2"><span className={label}>Nota (solo la ves vos)</span><input value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} placeholder="Ej.: paga los 5 de cada mes" className={field} /></label>
      </div>
      <label className="flex items-center gap-2 text-sm text-soft"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Cobro activo (si lo apagás, no cuenta en «por cobrar»)</label>
      <div className="flex gap-2">
        <button onClick={save} disabled={busy} className="flex-1 bg-accent text-app text-sm font-semibold rounded-xl py-2.5 disabled:opacity-60">{busy ? "Guardando..." : "Guardar ficha"}</button>
        {onCancel && <button onClick={onCancel} className="bg-field text-soft text-sm rounded-xl px-4">Cancelar</button>}
      </div>
    </div>
  );
}

function PaymentForm({ student, billing, accessUntil, payment, onCancel, onSaved }) {
  const [today] = useState(() => ymd(new Date()));
  const editing = !!payment;
  const [months, setMonths] = useState(payment?.months || 1);
  const [amount, setAmount] = useState(String(payment?.amount ?? billing?.price ?? ""));
  const [touchedAmount, setTouchedAmount] = useState(editing);
  const [paidOn, setPaidOn] = useState(payment?.paid_on || today);
  const [method, setMethod] = useState(payment?.method || billing?.method || "bancolombia");
  const [plan, setPlan] = useState(payment?.plan || billing?.plan || "");
  const [note, setNote] = useState(payment?.note || "");
  const [busy, setBusy] = useState(false);
  const currency = payment?.currency || billing?.currency || "COP";
  const cov = coverage({ accessUntil, paidOn, months });

  const pickMonths = (m) => {
    setMonths(m);
    if (!touchedAmount && billing?.price) setAmount(String(Number(billing.price) * m));
  };

  const save = async () => {
    const n = Number(amount);
    if (!n || n <= 0) return alert("Escribí el valor que pagó.");
    if (!paidOn || paidOn > today) return alert("La fecha del pago no puede ser futura.");
    setBusy(true);
    const { error } = editing
      ? await supabase.from("student_payments").update({ amount: n, paid_on: paidOn, method, plan: plan.trim() || null, note: note.trim() || null }).eq("id", payment.id)
      : await supabase.rpc("kin_register_payment", { p_user: student.id, p_amount: n, p_currency: currency, p_paid_on: paidOn, p_months: months, p_method: method, p_plan: plan, p_note: note });
    setBusy(false);
    if (error) return alert("No se pudo guardar el pago.");
    onSaved();
  };

  return (
    <div className="bg-card rounded-2xl p-4 space-y-3 border border-accent/30">
      <p className="text-ink text-sm font-semibold">{editing ? "Editar pago" : "Registrar pago"}</p>
      {!editing && (
        <div>
          <span className={label}>Cubre</span>
          <div className="flex flex-wrap gap-1.5">
            {[1, 2, 3, 6, 12].map((m) => (
              <button key={m} type="button" onClick={() => pickMonths(m)} className={`text-xs rounded-full px-3 py-1.5 ${months === m ? "bg-accent text-app font-semibold" : "bg-field text-soft"}`}>{m} {m === 1 ? "mes" : "meses"}</button>
            ))}
          </div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <label><span className={label}>Valor pagado ({currency})</span><input inputMode="numeric" value={amount} onChange={(e) => { setAmount(cleanMoney(e.target.value)); setTouchedAmount(true); }} className={field} /></label>
        <label><span className={label}>Fecha del pago</span><input type="date" value={paidOn} max={today} onChange={(e) => setPaidOn(e.target.value)} className={field} /></label>
        <label><span className={label}>Medio</span><select value={method} onChange={(e) => setMethod(e.target.value)} className={field}>{PAY_METHODS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}</select></label>
        <label><span className={label}>Plan</span><input value={plan} maxLength={60} onChange={(e) => setPlan(e.target.value)} className={field} /></label>
        <label className="col-span-2"><span className={label}>Nota (opcional)</span><input value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} placeholder="Ej.: descuento por 3 meses" className={field} /></label>
      </div>
      {!editing && <p className="text-soft text-xs">El acceso a la app queda hasta el <span className="text-ink font-semibold">{fmtDay(cov.to)}</span>.</p>}
      {editing && <p className="text-muted text-[11px]">Para cambiar los meses que cubre, borrá este pago y registralo de nuevo.</p>}
      <div className="flex gap-2">
        <button onClick={save} disabled={busy} className="flex-1 bg-accent text-app text-sm font-semibold rounded-xl py-2.5 disabled:opacity-60">{busy ? "Guardando..." : editing ? "Guardar cambios" : "Guardar pago"}</button>
        <button onClick={onCancel} className="bg-field text-soft text-sm rounded-xl px-4">Cancelar</button>
      </div>
    </div>
  );
}
