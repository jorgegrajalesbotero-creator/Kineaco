"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, FileText, Search, Wallet, X } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { fetchAllRows } from "@/lib/fetchAll";
import { useBackClose } from "@/lib/backStack";
import { formatMoney, methodLabel, monthLabel, payStatus, pendingTotals, statusLabel, summarize, toCSV, ymd } from "@/lib/payments";
import { BillingEditor, STATUS_STYLE } from "./BillingEditor";
import { ReceiptIssuerSheet } from "./ReceiptIssuerForm";

const FILTERS = [
  { key: "todos", label: "Todos" },
  { key: "vencido", label: "Vencidos" },
  { key: "pronto", label: "Vencen pronto" },
  { key: "al_dia", label: "Al día" },
  { key: "sin_ficha", label: "Sin ficha" },
];
const ORDER = { vencido: 0, pronto: 1, sin_fecha: 2, al_dia: 3 };
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Cuentas del coach: lo que cobró, lo que falta, quién vence y el historial de pagos de cada alumno
export function AccountsView() {
  const [today] = useState(() => ymd(new Date()));
  const [students, setStudents] = useState(null);
  const [payments, setPayments] = useState([]);
  const [missing, setMissing] = useState(false);
  const [filter, setFilter] = useState("todos");
  const [query, setQuery] = useState("");
  const [currency, setCurrency] = useState("COP");
  const [open, setOpen] = useState(null);
  const [issuerOpen, setIssuerOpen] = useState(false);

  async function load() {
    const probe = await supabase.from("student_billing").select("user_id").limit(1);
    if (probe.error) { setMissing(true); setStudents([]); return; }
    const since = `${Number(today.slice(0, 4)) - 1}-01-01`;
    const [{ data: profs }, bills, pays] = await Promise.all([
      supabase.from("profiles").select("id, full_name, access_until").eq("role", "alumno").order("full_name"),
      fetchAllRows(() => supabase.from("student_billing").select("*").order("user_id")),
      fetchAllRows(() => supabase.from("student_payments").select("*").gte("paid_on", since).order("paid_on", { ascending: false })),
    ]);
    const billMap = Object.fromEntries((bills || []).map((b) => [b.user_id, b]));
    const nameMap = Object.fromEntries((profs || []).map((p) => [p.id, p.full_name]));
    setStudents((profs || []).map((p) => ({ ...p, billing: billMap[p.id] || null })));
    setPayments((pays || []).map((p) => ({ ...p, full_name: nameMap[p.user_id] || "Alumno" })));
  }
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const usesUSD = useMemo(() => (students || []).some((s) => s.billing?.currency === "USD") || payments.some((p) => p.currency === "USD"), [students, payments]);
  const sum = useMemo(() => summarize(payments, today, currency), [payments, today, currency]);
  const pend = useMemo(() => pendingTotals(students, today, currency), [students, today, currency]);

  const rows = useMemo(() => {
    const q = norm(query);
    return (students || [])
      .map((s) => ({ ...s, st: payStatus(s.access_until, today) }))
      .filter((s) => !q || norm(s.full_name).includes(q))
      .filter((s) => filter === "todos" || (filter === "sin_ficha" ? !s.billing : s.st.key === filter))
      .sort((a, b) => (ORDER[a.st.key] - ORDER[b.st.key]) || String(a.access_until || "").localeCompare(String(b.access_until || "")));
  }, [students, query, filter, today]);

  const exportPayments = () => {
    const csv = toCSV(
      ["Recibo", "Fecha", "Alumno", "Plan", "Valor", "Moneda", "Medio", "Meses", "Cubre desde", "Cubre hasta", "Nota"],
      payments.map((p) => [p.receipt_no ?? "", p.paid_on, p.full_name, p.plan || "", p.amount, p.currency, methodLabel(p.method), p.months, p.covers_from || "", p.covers_to || "", p.note || ""]),
    );
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `kineaco-pagos-${today}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (missing) {
    return (
      <div className="p-4 md:p-8 max-w-3xl mx-auto">
        <h1 className="text-ink text-xl font-semibold flex items-center gap-2 mb-3"><Wallet size={20} className="text-accent" /> Cuentas</h1>
        <p className="text-muted text-sm bg-card rounded-2xl p-4">Falta correr el SQL de cuentas en Supabase (PEGAR-EN-SUPABASE.sql).</p>
      </div>
    );
  }

  const maxBar = Math.max(1, ...sum.series.map((m) => m.total));
  const monthName = new Date(`${today}T12:00:00`).toLocaleDateString("es-CO", { month: "long", year: "numeric" });
  const cards = [
    { label: "Cobrado este mes", value: formatMoney(sum.thisMonth, currency), sub: sum.change == null ? `Mes pasado: ${formatMoney(sum.prevMonth, currency)}` : `${sum.change >= 0 ? "+" : ""}${sum.change}% vs. el mes pasado`, tone: sum.change != null && sum.change < 0 ? "text-danger" : "text-accent" },
    { label: "Por cobrar", value: formatMoney(pend.amount, currency), sub: `${pend.overdue + pend.soon} ${pend.overdue + pend.soon === 1 ? "alumno" : "alumnos"}`, tone: "text-muted" },
    { label: "Vencidos", value: String(pend.overdue), sub: pend.overdue ? "Recordales por WhatsApp" : "Nadie vencido", tone: pend.overdue ? "text-danger" : "text-muted", valueTone: pend.overdue ? "text-danger" : "" },
    { label: "Vencen en 7 días", value: String(pend.soon), sub: formatMoney(pend.soonAmount, currency), tone: "text-muted", valueTone: pend.soon ? "text-accent" : "" },
  ];

  return (
    <div className="p-4 md:p-8 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <h1 className="text-ink text-xl font-semibold flex items-center gap-2"><Wallet size={20} className="text-accent" /> Cuentas <span className="text-muted text-sm font-normal capitalize">· {monthName}</span></h1>
        <div className="flex flex-wrap gap-2">
          {usesUSD && (
            <div className="flex bg-field rounded-xl p-0.5">
              {["COP", "USD"].map((c) => <button key={c} onClick={() => setCurrency(c)} className={`text-xs px-3 py-1.5 rounded-lg ${currency === c ? "bg-accent text-app font-semibold" : "text-soft"}`}>{c}</button>)}
            </div>
          )}
          <button onClick={() => setIssuerOpen(true)} className="bg-field text-soft text-sm rounded-xl px-3 py-2 flex items-center gap-1.5"><FileText size={15} /> Datos del recibo</button>
          <button onClick={exportPayments} disabled={!payments.length} className="bg-field text-soft text-sm rounded-xl px-3 py-2 flex items-center gap-1.5 disabled:opacity-50"><Download size={15} /> Exportar a Excel</button>
        </div>
      </div>

      {students === null ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{[0, 1, 2, 3].map((i) => <div key={i} className="h-24 rounded-2xl bg-card animate-pulse" />)}</div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
            {cards.map((c) => (
              <div key={c.label} className="bg-card rounded-2xl p-4">
                <p className="text-muted text-xs">{c.label}</p>
                <p className={`text-ink text-xl md:text-2xl font-semibold tabular-nums mt-1 ${c.valueTone || ""}`}>{c.value}</p>
                <p className={`text-[11px] mt-0.5 ${c.tone}`}>{c.sub}</p>
              </div>
            ))}
          </div>

          <div className="grid lg:grid-cols-3 gap-3 mb-6">
            <div className="bg-card rounded-2xl p-4 lg:col-span-2">
              <div className="flex items-baseline justify-between mb-3">
                <p className="text-ink text-sm font-medium">Cobrado por mes</p>
                <p className="text-muted text-[11px]">Este año: {formatMoney(sum.year, currency)}</p>
              </div>
              <div className="flex items-end gap-1.5 h-32">
                {sum.series.map((m, i) => (
                  <div key={m.key} className="flex-1 min-w-0 flex flex-col items-center justify-end h-full" title={`${monthLabel(m.key)}: ${formatMoney(m.total, currency)}`}>
                    <div className={`w-full rounded-t-md ${i === sum.series.length - 1 ? "bg-accent" : "bg-field-strong"}`} style={{ height: `${Math.max(m.total ? 4 : 2, Math.round((m.total / maxBar) * 100))}%` }} />
                  </div>
                ))}
              </div>
              <div className="flex gap-1.5 mt-1.5">
                {sum.series.map((m) => <p key={m.key} className="flex-1 min-w-0 text-center text-muted text-[9px] truncate capitalize">{monthLabel(m.key).split(" ")[0]}</p>)}
              </div>
            </div>
            <div className="bg-card rounded-2xl p-4">
              <p className="text-ink text-sm font-medium mb-2">Este mes</p>
              {Object.keys(sum.byPlan).length === 0 ? (
                <p className="text-muted text-xs">Todavía no hay pagos este mes.</p>
              ) : (
                <div className="space-y-3">
                  <Breakdown title="Por plan" data={sum.byPlan} currency={currency} />
                  <Breakdown title="Por medio" data={Object.fromEntries(Object.entries(sum.byMethod).map(([k, v]) => [methodLabel(k), v]))} currency={currency} />
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 mb-3">
            <div className="flex flex-wrap gap-1.5 flex-1">
              {FILTERS.map((f) => <button key={f.key} onClick={() => setFilter(f.key)} className={`text-xs rounded-full px-3 py-1.5 ${filter === f.key ? "bg-accent text-app font-semibold" : "bg-field text-soft"}`}>{f.label}</button>)}
            </div>
            <div className="relative w-full sm:w-56">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar alumno" className="w-full bg-field text-ink text-sm rounded-xl pl-8 pr-3 py-2 outline-none focus:ring-1 focus:ring-accent" />
            </div>
          </div>

          {rows.length === 0 ? (
            <p className="text-muted text-sm bg-card rounded-2xl p-4">No hay alumnos en esta lista.</p>
          ) : (
            <div className="bg-card rounded-2xl divide-y divide-field">
              {rows.map((s) => (
                <button key={s.id} onClick={() => setOpen(s)} className="w-full text-left px-4 py-3 flex items-center gap-3 hover:bg-field/40">
                  <div className="flex-1 min-w-0">
                    <p className="text-ink text-sm font-medium truncate">{s.full_name || "Alumno"}</p>
                    <p className="text-muted text-[11px] truncate">
                      {s.billing ? `${s.billing.plan} · ${formatMoney(s.billing.price, s.billing.currency)}` : "Sin ficha de cobro"}
                      {s.access_until ? ` · vence ${new Date(s.access_until).toLocaleDateString("es-CO", { day: "numeric", month: "short" })}` : ""}
                    </p>
                  </div>
                  <span className={`shrink-0 text-[11px] font-semibold rounded-full px-2.5 py-0.5 ${STATUS_STYLE[s.st.key]}`}>{statusLabel(s.st)}</span>
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {issuerOpen && <ReceiptIssuerSheet onClose={() => setIssuerOpen(false)} />}
      {open && <BillingSheet student={open} onClose={() => setOpen(null)} onChanged={load} />}
    </div>
  );
}

function Breakdown({ title, data, currency }) {
  const total = Object.values(data).reduce((s, v) => s + v, 0) || 1;
  return (
    <div>
      <p className="text-muted text-[11px] mb-1">{title}</p>
      {Object.entries(data).sort((a, b) => b[1] - a[1]).map(([k, v]) => (
        <div key={k} className="mb-1.5">
          <div className="flex justify-between text-xs"><span className="text-soft truncate">{k}</span><span className="text-ink tabular-nums">{formatMoney(v, currency)}</span></div>
          <div className="h-1.5 rounded-full bg-field mt-0.5 overflow-hidden"><div className="h-full bg-accent rounded-full" style={{ width: `${Math.round((v / total) * 100)}%` }} /></div>
        </div>
      ))}
    </div>
  );
}

function BillingSheet({ student, onClose, onChanged }) {
  useBackClose(true, onClose);
  return (
    <div className="fixed inset-0 bg-black/60 flex items-end md:items-center justify-center z-[70]" onClick={onClose}>
      <div role="dialog" aria-label={student.full_name || "Alumno"} onClick={(e) => e.stopPropagation()}
        className="bg-deep border border-white/[0.06] w-full max-w-lg rounded-t-2xl md:rounded-2xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] md:pb-5 max-h-[92dvh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="min-w-0">
            <p className="text-accent text-xs font-semibold flex items-center gap-1.5"><Wallet size={13} /> Cuenta</p>
            <h2 className="text-ink text-lg font-semibold truncate">{student.full_name || "Alumno"}</h2>
          </div>
          <button onClick={onClose} aria-label="Cerrar" className="text-muted shrink-0"><X size={20} /></button>
        </div>
        <BillingEditor student={student} onChanged={onChanged} />
      </div>
    </div>
  );
}
