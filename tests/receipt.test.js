import { describe, expect, it } from "vitest";
import { issuerReady, partyLines, receiptConcept, receiptNumber } from "@/lib/receipt";

describe("recibo de pago", () => {
  it("número con ceros", () => {
    expect(receiptNumber(42)).toBe("0000042");
    expect(receiptNumber(null)).toBe("—");
  });
  it("concepto con lo que cubre", () => {
    expect(receiptConcept({ plan: "Plan completo", covers_from: "2026-12-21", covers_to: "2027-01-21" })).toMatch(/^Plan completo · 21 dic 2026 – 21 ene 2027$/);
    expect(receiptConcept({})).toBe("Plan de entrenamiento");
  });
  it("datos del emisor y del alumno", () => {
    expect(issuerReady({ business_name: " " })).toBe(false);
    expect(partyLines({ doc_type: "NIT", doc_number: "1152215522-1", city: "Medellín", phone: "+57 300" }, { isIssuer: true }))
      .toEqual(["NIT: 1152215522-1", "Medellín", "Teléfono: +57 300"]);
    expect(partyLines({ doc_id: "1152694407", email: "a@b.co" })).toEqual(["CC: 1152694407", "Email: a@b.co"]);
  });
});
