import { describe, it, expect } from "vitest";
import { PLAN_MODELS, defaultDayGoals, modelPhases, modelPhasesFor, planModel, splitWeeks } from "@/lib/planModels";
import { planWeeks } from "@/lib/loadCalc";

describe("tipos de planeación", () => {
  it("todos tienen fases de partida que dan semanas con datos", () => {
    PLAN_MODELS.forEach((m) => {
      const phases = modelPhases(m.key);
      expect(phases.length).toBeGreaterThan(0);
      const weeks = planWeeks(phases, 0);
      expect(weeks.length).toBeGreaterThan(0);
    });
  });
  it("la lineal sube el % y la inversa lo baja", () => {
    const up = planWeeks(modelPhases("lineal"), 0).filter((w) => w.phase.phase_type !== "descarga");
    expect(up[up.length - 1].pct).toBeGreaterThan(up[0].pct);
    const down = planWeeks(modelPhases("lineal_inversa"), 0);
    expect(down[down.length - 1].pct).toBeLessThan(down[0].pct);
  });
  it("la ondulante semanal alterna fuerza, hipertrofia y resistencia y sube cada vuelta", () => {
    const w = planWeeks(modelPhases("ondulante_semanal", { cycles: 2 }), 0);
    expect(w.map((x) => x.phase.phase_type)).toEqual(["fuerza", "hipertrofia", "resistencia", "fuerza", "hipertrofia", "resistencia"]);
    expect(w[3].pct).toBe(82.5);
  });
  it("la autorregulada saca el % del RIR", () => {
    const w = planWeeks(modelPhases("rir"), 0);
    expect(w[0].rir).toBe(3);
    expect(w[0].pct).not.toBeNull();
  });
  it("tipo desconocido = ATR", () => {
    expect(planModel("xx").key).toBe("atr");
  });
  it("objetivos de partida por día", () => {
    expect(defaultDayGoals(["Lunes", "Miércoles", "Viernes"])).toEqual({ Lunes: "fuerza", "Miércoles": "hipertrofia", Viernes: "resistencia" });
  });
  it("reparte las semanas solas según la duración", () => {
    expect(splitWeeks(7, [4, 4, 3])).toEqual([3, 2, 2]);
    expect(splitWeeks(2, [4, 3, 2])).toEqual([1, 1]);
    const sum = (ph) => ph.reduce((t, p) => t + Number(p.weeks), 0);
    PLAN_MODELS.forEach((m) => {
      [1, 3, 4, 6, 8, 12, 16].forEach((w) => expect(sum(modelPhasesFor(m.key, w))).toBe(w));
    });
    expect(modelPhasesFor("lineal", 8).map((p) => [p.phase_type, p.weeks])).toEqual([["hipertrofia", "3"], ["fuerza", "2"], ["maxima", "2"], ["descarga", "1"]]);
    expect(modelPhasesFor("atr", 4).map((p) => [p.phase_type, p.weeks])).toEqual([["acumulacion", "2"], ["transformacion", "1"], ["realizacion", "1"]]);
    expect(modelPhasesFor("ondulante_semanal", 5).map((p) => p.phase_type)).toEqual(["fuerza", "hipertrofia", "resistencia", "fuerza", "hipertrofia"]);
    expect(modelPhasesFor("ondulante_diaria", 4).map((p) => p.phase_type)).toEqual(["progresion"]);
  });
});
