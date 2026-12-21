// Informe de medidas en PDF: una medición (y la que se compara), composición, salud y metas.
import { createPdf, safeFileName, textWidth } from "@/lib/pdf";
import { TAPE_FIELDS, col, computeResults } from "@/lib/measurements";
import { GOAL_FIELDS, bpInfo, fieldValue, goalProgress, hrInfo } from "@/lib/measureExtras";

const fmt = (v, d = 1) => (v == null ? "—" : Number(v).toFixed(d).replace(/\.0+$/, "").replace(".", ","));
const sign = (v, d = 1) => (v == null || Number(Math.abs(v).toFixed(d)) === 0 ? "" : `${v > 0 ? "+" : "-"}${fmt(Math.abs(v), d)}`);
const day = (d) => {
  const [y, m, dd] = String(d).slice(0, 10).split("-");
  return `${dd}/${m}/${y}`;
};

export function buildMeasurePdf({ studentName, m, prev = null, goals = [], firstRow = null, sex = "mujer", t = (x) => x }) {
  const doc = createPdf({ margin: 44 });
  const M = doc.margin;
  const CW = doc.contentWidth;
  const INK = [0.1, 0.1, 0.1], SOFT = [0.38, 0.38, 0.38], LINE = [0.86, 0.86, 0.86], ACCENT = [0.84, 1, 0.36];
  const mm = { ...m, sex: m.sex || sex };
  const pp = prev ? { ...prev, sex: prev.sex || sex } : null;
  const r = computeResults(mm);
  const p = pp ? computeResults(pp) : {};

  doc.rect(M, doc.y, 28, 4, ACCENT);
  doc.y += 12;
  doc.text(t("Informe de medidas"), M, doc.y, { size: 20, bold: true, color: INK });
  doc.y += 28;
  doc.text(studentName || "", M, doc.y, { size: 12, color: INK });
  doc.y += 16;
  doc.text(pp ? `${day(mm.measured_on)}  ·  ${t("comparado con")} ${day(pp.measured_on)}` : day(mm.measured_on), M, doc.y, { size: 10, color: SOFT });
  doc.y += 22;

  // Tabla: medida · valor · anterior · cambio
  const cols = [M, M + CW * 0.48, M + CW * 0.66, M + CW * 0.84];
  const header = (title) => {
    doc.ensure(40);
    doc.text(title, M, doc.y, { size: 12, bold: true, color: INK });
    doc.y += 18;
    [t("Medida"), t("Valor"), pp ? t("Antes") : "", pp ? t("Cambio") : ""].forEach((h, i) => h && doc.text(h, cols[i], doc.y, { size: 9, bold: true, color: SOFT }));
    doc.y += 13;
    doc.line(M, doc.y, M + CW, doc.y, LINE);
    doc.y += 6;
  };
  const row = (label, v, b, unit = "", d = 1) => {
    if (v == null && b == null) return;
    doc.ensure(16);
    doc.text(label, cols[0], doc.y, { size: 10, color: INK });
    doc.text(v == null ? "—" : `${fmt(v, d)}${unit}`, cols[1], doc.y, { size: 10, bold: true, color: INK });
    if (pp) {
      doc.text(b == null ? "—" : `${fmt(b, d)}${unit}`, cols[2], doc.y, { size: 10, color: SOFT });
      if (v != null && b != null) doc.text(sign(v - b, d), cols[3], doc.y, { size: 10, color: INK });
    }
    doc.y += 15;
  };

  header(t("Composición"));
  row(t("Peso"), mm.weight_kg, pp?.weight_kg, " kg");
  row(t("% de grasa"), r.bodyFat?.value, p.bodyFat?.value, " %");
  row(t("Masa grasa"), r.fatKg, p.fatKg, " kg");
  row(t("Masa libre de grasa"), r.leanKg, p.leanKg, " kg");
  row("FFMI", r.ffmi?.value, p.ffmi?.value);
  row(t("IMC"), r.bmi?.value, p.bmi?.value);
  doc.y += 10;

  header(t("Medidas (cm)"));
  TAPE_FIELDS.forEach((f) => {
    if (f.side) {
      row(`${t(f.label)} ${t("der.")}`, mm[col(f.key, "r")], pp?.[col(f.key, "r")]);
      row(`${t(f.label)} ${t("izq.")}`, mm[col(f.key, "l")], pp?.[col(f.key, "l")]);
    } else row(t(f.label), mm[col(f.key)], pp?.[col(f.key)]);
  });
  doc.y += 10;

  const bp = bpInfo(mm.bp_sys, mm.bp_dia), hr = hrInfo(mm.resting_hr);
  if (bp || hr || r.whtr || r.whr) {
    header(t("Salud"));
    if (bp) {
      doc.text(t("Presión arterial"), cols[0], doc.y, { size: 10, color: INK });
      doc.text(`${mm.bp_sys}/${mm.bp_dia}  ·  ${t(bp.label)}`, cols[1], doc.y, { size: 10, bold: true, color: INK });
      doc.y += 15;
    }
    row(t("Pulso en reposo"), mm.resting_hr, pp?.resting_hr, " lpm", 0);
    row(t("Cintura / estatura"), r.whtr?.value, p.whtr?.value, "", 2);
    row(t("Cintura / cadera"), r.whr?.value, p.whr?.value, "", 2);
    doc.y += 10;
  }

  const active = (goals || []).map((g) => ({ g, f: GOAL_FIELDS.find((x) => x.key === g.field) })).filter((x) => x.f);
  if (active.length) {
    doc.ensure(40);
    doc.text(t("Metas"), M, doc.y, { size: 12, bold: true, color: INK });
    doc.y += 18;
    active.forEach(({ g, f }) => {
      const current = fieldValue(g.field, mm, sex);
      const start = g.start_value ?? (firstRow ? fieldValue(g.field, firstRow, sex) : null);
      const pr = goalProgress({ start, current, target: g.target });
      doc.ensure(30);
      doc.text(`${t(f.label)}: ${fmt(current)} ${f.unit} · ${t("meta")} ${fmt(g.target)} ${f.unit}`, M, doc.y, { size: 10, color: INK });
      const label = pr.done ? t("¡Lograda!") : pr.pct != null ? `${pr.pct}%` : "";
      if (label) doc.text(label, M + CW - textWidth(label, 10, true), doc.y, { size: 10, bold: true, color: INK });
      doc.y += 14;
      doc.rect(M, doc.y, CW, 5, LINE);
      if (pr.pct) doc.rect(M, doc.y, (CW * pr.pct) / 100, 5, [0.3, 0.55, 0.15]);
      doc.y += 14;
    });
  }
  return doc.toBlob();
}

export const measurePdfName = (studentName, date) => `medidas-${safeFileName(studentName || "alumno")}-${String(date).slice(0, 10)}.pdf`;
