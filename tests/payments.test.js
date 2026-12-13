import { describe, expect, it } from "vitest";
import { coverage, formatMoney, payStatus, pendingTotals, reminderText, statusLabel, summarize, toCSV, waLink, waNumber } from "@/lib/payments";

describe("cuentas", () => {
  it("estado según el vencimiento", () => {
    expect(payStatus(null, "2026-12-13").key).toBe("sin_fecha");
    expect(payStatus("2026-12-10", "2026-12-13")).toEqual({ key: "vencido", days: -3 });
    expect(payStatus("2026-12-16", "2026-12-13")).toEqual({ key: "pronto", days: 3 });
    expect(payStatus("2027-01-20", "2026-12-13").key).toBe("al_dia");
    expect(statusLabel({ key: "pronto", days: 0 })).toBe("Vence hoy");
    expect(statusLabel({ key: "vencido", days: -3 })).toBe("Vencido hace 3 días");
  });
  it("un pago corre el vencimiento desde donde iba", () => {
    expect(coverage({ accessUntil: "2026-12-20", paidOn: "2026-12-13", months: 1 })).toEqual({ from: "2026-12-20", to: "2027-01-20" });
    expect(coverage({ accessUntil: "2026-12-01", paidOn: "2026-12-13", months: 3 })).toEqual({ from: "2026-12-13", to: "2027-03-13" });
    expect(coverage({ accessUntil: null, paidOn: "2027-01-31", months: 1 })).toEqual({ from: "2027-01-31", to: "2027-02-28" });
  });
  it("resumen del mes", () => {
    const pays = [
      { paid_on: "2026-12-02", amount: 320000, plan: "Plan completo", method: "bancolombia" },
      { paid_on: "2026-12-05", amount: 100000, plan: "App Kineaco", method: "efectivo" },
      { paid_on: "2026-11-03", amount: 320000, plan: "Plan completo", method: "bancolombia" },
      { paid_on: "2026-12-05", amount: 90, plan: "Plan completo", method: "efectivo", currency: "USD" },
    ];
    const s = summarize(pays, "2026-12-13");
    expect(s.thisMonth).toBe(420000);
    expect(s.prevMonth).toBe(320000);
    expect(s.change).toBe(31);
    expect(s.series).toHaveLength(12);
    expect(s.byMethod).toEqual({ bancolombia: 320000, efectivo: 100000 });
    expect(summarize(pays, "2026-12-13", "USD").thisMonth).toBe(90);
  });
  it("por cobrar", () => {
    const st = [
      { access_until: "2026-12-10", billing: { price: 320000 } },
      { access_until: "2026-12-15", billing: { price: 100000 } },
      { access_until: "2027-02-01", billing: { price: 320000 } },
      { access_until: "2026-12-01", billing: { price: 320000, active: false } },
      { access_until: "2026-12-01" },
    ];
    expect(pendingTotals(st, "2026-12-13")).toEqual({ amount: 420000, overdue: 1, soon: 1, soonAmount: 100000 });
  });
  it("WhatsApp y textos", () => {
    expect(waNumber("322 543 3379")).toBe("573225433379");
    expect(waNumber("+1 (305) 555-0100")).toBe("13055550100");
    expect(waNumber("123")).toBe("");
    expect(waLink("", "x")).toBe("");
    expect(reminderText({ name: "Laura Gómez", plan: "Plan completo", price: 320000, until: "2026-12-16" })).toMatch(/^¡Hola Laura! .*\$320\.000.*16 de diciembre/);
    expect(formatMoney(90, "USD")).toBe("US$90");
  });
  it("CSV seguro para Excel", () => {
    const csv = toCSV(["a", "b"], [["=1+1", "x;y"]]);
    expect(csv).toContain("'=1+1");
    expect(csv).toContain('"x;y"');
  });
});
