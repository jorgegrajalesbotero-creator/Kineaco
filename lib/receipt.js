// Recibo de pago en PDF (como el de Brain Box, pero con título «Recibo de pago»: no es una factura
// electrónica de la DIAN, que lleva CUFE y QR). Datos del coach (emisor), del alumno, número, fechas,
// concepto, medio de pago y total.
import { createPdf, safeFileName, textWidth } from "@/lib/pdf";
import { formatMoney, methodLabel } from "@/lib/payments";

export const DOC_TYPES = ["CC", "NIT", "CE", "PP"];

// 42 → "0000042"
export const receiptNumber = (n) => (n == null ? "—" : String(n).padStart(7, "0"));

const fmtDate = (d) => {
  if (!d) return "";
  const [y, m, day] = String(d).slice(0, 10).split("-");
  return `${day}/${m}/${y}`;
};
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const fmtShort = (d) => {
  if (!d) return "";
  const [y, m, day] = String(d).slice(0, 10).split("-").map(Number);
  return `${day} ${MESES[m - 1]} ${y}`;
};

// «Plan completo · 21 dic 2026 – 21 ene 2027» (o el plan solo si no se sabe qué cubre)
export function receiptConcept(payment) {
  const plan = payment?.plan || "Plan de entrenamiento";
  if (payment?.covers_from && payment?.covers_to) return `${plan} · ${fmtShort(payment.covers_from)} – ${fmtShort(payment.covers_to)}`;
  return plan;
}

// ¿Faltan datos del coach para poder hacer el recibo?
export const issuerReady = (iss) => !!(iss && String(iss.business_name || "").trim());

// Las líneas de cada bloque de datos (sin las vacías)
export function partyLines(p, { isIssuer = false } = {}) {
  if (!p) return [];
  return [
    isIssuer ? (p.doc_number ? `${p.doc_type || "CC"}: ${p.doc_number}` : "") : p.doc_id ? `CC: ${p.doc_id}` : "",
    p.address || "",
    p.city || "",
    p.phone ? `Teléfono: ${p.phone}` : "",
    p.email ? `Email: ${p.email}` : "",
  ].filter(Boolean);
}

export function buildReceiptPdf({ issuer, student, payment }) {
  const doc = createPdf({ margin: 48 });
  const M = doc.margin;
  const CW = doc.contentWidth;
  const INK = [0.1, 0.1, 0.1];
  const SOFT = [0.35, 0.35, 0.35];
  const LINE = [0.85, 0.85, 0.85];
  const ACCENT = [0.84, 1, 0.36]; // lima de la marca

  // Encabezado: marca y número
  doc.rect(M, doc.y, 28, 4, ACCENT);
  doc.y += 12;
  doc.text(issuer.business_name, M, doc.y, { size: 20, bold: true, color: INK });
  const title = "Recibo de pago";
  doc.text(title, M + CW - textWidth(title, 13, true), doc.y + 4, { size: 13, bold: true, color: SOFT });
  doc.y += 34;
  [["Recibo N.º", receiptNumber(payment.receipt_no)], ["Fecha de emisión", fmtDate(new Date().toISOString())], ["Fecha de pago", fmtDate(payment.paid_on)]].forEach(([k, v]) => {
    doc.text(`${k}: `, M, doc.y, { size: 10, bold: true, color: INK });
    doc.text(v, M + textWidth(`${k}: `, 10, true), doc.y, { size: 10, color: INK });
    doc.y += 15;
  });
  doc.y += 8;
  doc.line(M, doc.y, M + CW, doc.y, LINE);
  doc.y += 18;

  // Emisor y alumno en dos columnas
  const colW = CW / 2 - 10;
  const top = doc.y;
  const block = (x, name, lines) => {
    let y = top;
    doc.text(name, x, y, { size: 10.5, bold: true, color: INK });
    y += 16;
    lines.forEach((l) => doc.wrap(l, colW, 10).forEach((w) => { doc.text(w, x, y, { size: 10, color: INK }); y += 14; }));
    return y;
  };
  const y1 = block(M, issuer.business_name, partyLines(issuer, { isIssuer: true }));
  const y2 = block(M + CW / 2 + 10, student.name || "Alumno", partyLines(student));
  doc.y = Math.max(y1, y2) + 26;

  // Concepto y precio
  const amount = formatMoney(payment.amount, payment.currency);
  doc.text("Concepto", M + 8, doc.y, { size: 11, bold: true, color: INK });
  doc.text("Precio", M + CW - 8 - textWidth("Precio", 11, true), doc.y, { size: 11, bold: true, color: INK });
  doc.y += 18;
  doc.line(M, doc.y, M + CW, doc.y, LINE, 1);
  doc.y += 10;
  const concept = doc.wrap(receiptConcept(payment), CW - 140, 11);
  concept.forEach((l, i) => {
    doc.text(l, M + 8, doc.y, { size: 11, color: INK });
    if (i === 0) doc.text(amount, M + CW - 8 - textWidth(amount, 11), doc.y, { size: 11, color: INK });
    doc.y += 15;
  });
  if (payment.months > 1) { doc.text(`${payment.months} meses`, M + 8, doc.y, { size: 9.5, color: SOFT }); doc.y += 14; }
  doc.y += 18;

  // Medio de pago y total
  const half = M + CW / 2 + 10;
  const totalsTop = doc.y;
  doc.text("Medio de pago", M, totalsTop, { size: 12, color: SOFT });
  doc.text(methodLabel(payment.method), M, totalsTop + 30, { size: 11, color: INK });
  doc.text("Total", half, totalsTop, { size: 12, color: SOFT });
  let ty = totalsTop + 26;
  [["Subtotal", amount, false], ["Total", amount, true]].forEach(([k, v, bold]) => {
    doc.line(half, ty, M + CW, ty, LINE);
    ty += 8;
    doc.text(k, half + 8, ty, { size: 11, bold: true, color: INK });
    doc.text(v, M + CW - 8 - textWidth(v, 11, bold), ty, { size: 11, bold, color: INK });
    ty += 20;
  });
  doc.y = Math.max(ty, totalsTop + 50) + 30;

  if (payment.note) {
    doc.paragraph(`Nota: ${payment.note}`, { size: 9.5, color: SOFT, after: 8 });
  }
  doc.paragraph(issuer.footer || "Gracias por entrenar con nosotros.", { size: 9.5, color: SOFT, after: 4 });
  doc.paragraph("Este documento es un recibo de pago y no reemplaza una factura electrónica.", { size: 8, color: [0.55, 0.55, 0.55] });

  return doc.toBlob();
}

export const receiptFileName = (payment, studentName) => `recibo-${receiptNumber(payment.receipt_no)}-${safeFileName(studentName || "alumno")}.pdf`;

// En el celular abre «Compartir» (WhatsApp, correo…); en el computador lo descarga
export async function shareOrDownload(blob, filename, text = "") {
  try {
    const file = new File([blob], filename, { type: "application/pdf" });
    if (typeof navigator !== "undefined" && navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: filename, text });
      return "shared";
    }
  } catch (e) {
    if (e?.name === "AbortError") return "cancelled";
  }
  const { downloadBlob } = await import("@/lib/pdf");
  downloadBlob(blob, filename);
  return "downloaded";
}
