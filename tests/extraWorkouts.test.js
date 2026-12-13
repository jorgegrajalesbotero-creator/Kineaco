import { describe, expect, it } from "vitest";
import { extraSummary, validateExtra, watchSummary } from "@/lib/extraWorkouts";

describe("entrenos extra", () => {
  it("resumen corto", () => {
    expect(extraSummary({ kind: "correr", minutes: 45, intensity: "media" })).toBe("🏃 Correr · 45 min · Media");
    expect(extraSummary({ kind: "bici" })).toBe("🚴 Bici");
    expect(extraSummary({ kind: "correr", minutes: 45, distance_m: 8200 })).toBe("🏃 Correr · 45 min · 8,2 km");
    expect(watchSummary({ avg_hr: 152, max_hr: 178, calories: 610 })).toBe("❤ 152 ppm (máx. 178) · 610 kcal");
  });
  it("revisa lo escrito", () => {
    expect(validateExtra({ kind: "correr", minutes: "45", doneOn: "2026-11-30" }, "2026-11-30")).toBe("");
    expect(validateExtra({ kind: "x", minutes: "", doneOn: "2026-11-30" })).toBe("Elija qué hizo.");
    expect(validateExtra({ kind: "nadar", minutes: "0", doneOn: "2026-11-30" })).toMatch(/minutos/);
    expect(validateExtra({ kind: "nadar", minutes: "", doneOn: "2026-12-05" }, "2026-11-30")).toMatch(/futura/);
  });
});
