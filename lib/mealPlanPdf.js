// Plan de comidas en PDF para entregar al alumno.
import { createPdf, safeFileName, textWidth } from "@/lib/pdf";
import { PLAN_MEALS, optionTotals, planDayTotals } from "@/lib/foods";

const LABELS = { desayuno: "Desayuno", almuerzo: "Almuerzo", cena: "Cena", snack: "Snacks" };
const fmt = (v) => (v == null ? "" : String(Math.round(Number(v) * 10) / 10).replace(".", ","));

export function buildMealPlanPdf({ studentName, plan, note, targetKcal }) {
  const doc = createPdf({ margin: 44 });
  const M = doc.margin;
  const CW = doc.contentWidth;
  const INK = [0.1, 0.1, 0.1], SOFT = [0.4, 0.4, 0.4], LINE = [0.86, 0.86, 0.86], ACCENT = [0.84, 1, 0.36];

  doc.rect(M, doc.y, 28, 4, ACCENT);
  doc.y += 12;
  doc.text("Plan de comidas", M, doc.y, { size: 20, bold: true, color: INK });
  doc.y += 28;
  doc.text(studentName || "", M, doc.y, { size: 12, color: INK });
  doc.y += 16;
  const tot = planDayTotals(plan);
  const sum = `Día con la opción 1: ${fmt(tot.kcal)} kcal · Proteína ${fmt(tot.p)} g · Carbohidratos ${fmt(tot.c)} g · Grasas ${fmt(tot.f)} g`;
  doc.paragraph(targetKcal ? `${sum} (meta ${fmt(targetKcal)} kcal)` : sum, { size: 9, color: SOFT });
  doc.y += 10;

  if (note) {
    doc.ensure(40);
    doc.text("Indicaciones", M, doc.y, { size: 12, bold: true, color: INK });
    doc.y += 16;
    doc.paragraph(note, { size: 10, color: INK });
    doc.y += 10;
  }

  for (const meal of PLAN_MEALS) {
    const opts = plan?.[meal] || [];
    if (!opts.length) continue;
    doc.ensure(50);
    doc.text(LABELS[meal], M, doc.y, { size: 13, bold: true, color: INK });
    doc.y += 16;
    doc.line(M, doc.y, M + CW, doc.y, LINE);
    doc.y += 14;
    opts.forEach((o, i) => {
      doc.ensure(34);
      const head = `Opción ${i + 1}${o.title ? ` · ${o.title}` : ""}`;
      doc.text(head, M, doc.y, { size: 10, bold: true, color: INK });
      const t = optionTotals(o);
      const right = t.kcal ? `${fmt(t.kcal)} kcal · P ${fmt(t.p)} · C ${fmt(t.c)} · G ${fmt(t.f)}` : "";
      if (right) doc.text(right, M + CW - textWidth(right, 9), doc.y, { size: 9, color: SOFT });
      doc.y += 14;
      for (const it of o.items) {
        doc.ensure(14);
        doc.text(`·  ${it.name}${it.grams ? ` (${fmt(it.grams)} g)` : ""}`, M + 8, doc.y, { size: 10, color: INK });
        if (it.kcal != null) {
          const k = `${fmt(it.kcal)} kcal`;
          doc.text(k, M + CW - textWidth(k, 9), doc.y, { size: 9, color: SOFT });
        }
        doc.y += 13;
      }
      doc.y += 6;
    });
    doc.y += 6;
  }
  doc.ensure(20);
  doc.text("Valores por porción calculados con la tabla del ICBF (TCAC 2018) y Open Food Facts.", M, doc.y, { size: 8, color: SOFT });
  return doc.toBlob();
}

export const mealPlanPdfName = (studentName) => `plan-de-comidas-${safeFileName(studentName || "alumno")}.pdf`;
