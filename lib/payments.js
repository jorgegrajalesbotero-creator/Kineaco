// Cuentas del coach: cobros de sus alumnos (plan, valor, vencimiento, pagos y resúmenes).
// Solo lo ve el coach. El vencimiento es el mismo del acceso a la app (profiles.access_until):
// al registrar un pago, el acceso se corre los meses que cubre.

export const PAY_METHODS = [
  { key: "bancolombia", label: "Bancolombia" },
  { key: "efectivo", label: "Efectivo" },
];
export const CURRENCIES = ["COP", "USD"];
export const SOON_DAYS = 7; // "vence pronto" = en los próximos 7 días

export const methodLabel = (k) => PAY_METHODS.find((m) => m.key === k)?.label || k || "";

const pad = (n) => String(n).padStart(2, "0");
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
// Día (AAAA-MM-DD) en la hora local: access_until viene con hora en UTC (fin del día en Colombia = 4:59 a. m. UTC del día siguiente)
const dayOf = (v) => {
  if (!v) return null;
  const s = String(v);
  if (s.length <= 10) return s;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s.slice(0, 10) : ymd(d);
};
export { dayOf };
const daysBetween = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 86400000);

// "$320.000" · "US$90"
export function formatMoney(n, currency = "COP") {
  const v = Math.round(Number(n) || 0);
  const s = v.toLocaleString("es-CO");
  return currency === "USD" ? `US$${s}` : `$${s}`;
}

// Estado del alumno según la fecha en que vence su acceso (o el pago)
// → { key: "vencido" | "pronto" | "al_dia" | "sin_fecha", days }
export function payStatus(accessUntil, today) {
  const until = dayOf(accessUntil);
  if (!until) return { key: "sin_fecha", days: null };
  const days = daysBetween(today, until);
  if (days < 0) return { key: "vencido", days };
  if (days <= SOON_DAYS) return { key: "pronto", days };
  return { key: "al_dia", days };
}

export function statusLabel(st) {
  if (st.key === "vencido") return st.days === -1 ? "Venció ayer" : `Vencido hace ${-st.days} días`;
  if (st.key === "pronto") return st.days === 0 ? "Vence hoy" : st.days === 1 ? "Vence mañana" : `Vence en ${st.days} días`;
  if (st.key === "al_dia") return "Al día";
  return "Sin fecha";
}

// Qué cubre un pago: desde el vencimiento actual (si todavía no ha vencido) o desde el día que pagó
export function coverage({ accessUntil, paidOn, months }) {
  const until = dayOf(accessUntil);
  const from = until && until >= paidOn ? until : paidOn;
  const d = new Date(`${from}T12:00:00`);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + Number(months || 1));
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return { from, to: ymd(d) };
}

const monthKey = (day) => String(day).slice(0, 7);
export function monthLabel(key) {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 15).toLocaleDateString("es-CO", { month: "short", year: "2-digit" }).replace(".", "");
}

// Resumen de lo cobrado (en una moneda): este mes, el anterior, los últimos 12 meses, por plan y por medio
export function summarize(payments, today, currency = "COP") {
  const rows = (payments || []).filter((p) => (p.currency || "COP") === currency);
  const thisKey = monthKey(today);
  const d = new Date(`${today}T12:00:00`);
  const months = [];
  for (let i = 11; i >= 0; i--) {
    const x = new Date(d.getFullYear(), d.getMonth() - i, 15);
    months.push(`${x.getFullYear()}-${pad(x.getMonth() + 1)}`);
  }
  const byMonth = Object.fromEntries(months.map((k) => [k, 0]));
  const byPlan = {};
  const byMethod = {};
  rows.forEach((p) => {
    const k = monthKey(p.paid_on);
    const a = Number(p.amount) || 0;
    if (k in byMonth) byMonth[k] += a;
    if (k === thisKey) {
      byPlan[p.plan || "Sin plan"] = (byPlan[p.plan || "Sin plan"] || 0) + a;
      byMethod[p.method] = (byMethod[p.method] || 0) + a;
    }
  });
  const prevKey = months[10];
  const thisMonth = byMonth[thisKey];
  const prevMonth = byMonth[prevKey];
  const change = prevMonth > 0 ? Math.round(((thisMonth - prevMonth) / prevMonth) * 100) : null;
  const year = rows.filter((p) => String(p.paid_on).slice(0, 4) === thisKey.slice(0, 4)).reduce((s, p) => s + (Number(p.amount) || 0), 0);
  return { thisMonth, prevMonth, change, year, series: months.map((k) => ({ key: k, total: byMonth[k] })), byPlan, byMethod };
}

// Lo que falta por cobrar: alumnos con ficha activa vencidos o que vencen pronto
export function pendingTotals(students, today, currency = "COP") {
  let amount = 0, overdue = 0, soon = 0, soonAmount = 0;
  (students || []).forEach((s) => {
    if (!s.billing || s.billing.active === false || (s.billing.currency || "COP") !== currency) return;
    const st = payStatus(s.access_until, today);
    const price = Number(s.billing.price) || 0;
    if (st.key === "vencido") { overdue++; amount += price; }
    if (st.key === "pronto") { soon++; soonAmount += price; amount += price; }
  });
  return { amount, overdue, soon, soonAmount };
}

// Número de WhatsApp: 10 dígitos de Colombia → con 57 adelante. Devuelve "" si no sirve.
export function waNumber(phone) {
  let d = String(phone || "").replace(/\D/g, "");
  if (d.length === 10 && d.startsWith("3")) d = `57${d}`;
  return d.length >= 11 && d.length <= 15 ? d : "";
}

export function reminderText({ name, plan, price, currency, until }) {
  const first = String(name || "").trim().split(/\s+/)[0] || "";
  const fecha = until ? new Date(`${dayOf(until)}T12:00:00`).toLocaleDateString("es-CO", { day: "numeric", month: "long" }) : "";
  const valor = price ? ` (${formatMoney(price, currency)})` : "";
  return `¡Hola ${first}! Te recuerdo que tu ${plan || "plan"}${valor} ${fecha ? `vence el ${fecha}` : "está por vencer"}. Puedes pagar por Bancolombia o en efectivo. Cualquier cosa me dices 💪`;
}

export function waLink(phone, text) {
  const n = waNumber(phone);
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : "";
}

// CSV para abrir en Excel (separado por punto y coma, como lo usa Excel en español)
export function toCSV(header, rows) {
  const cell = (v) => {
    const s = v == null ? "" : String(v);
    const safe = /^[=+\-@]/.test(s) ? `'${s}` : s; // evita que Excel lo tome como fórmula
    return /[";\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return "﻿" + [header, ...rows].map((r) => r.map(cell).join(";")).join("\r\n");
}
