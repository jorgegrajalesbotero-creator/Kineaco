import { describe, expect, it } from "vitest";
import { customHabitId, dayStatus, habitLabel, habitList, habitStreak, macroTargets, mealCopy, pctOf, sameMeal, sumMacros, waterTarget, weekSeries } from "@/lib/nutrition";

describe("nutrición", () => {
  it("metas de macros: calculadas y las del coach mandan", () => {
    expect(macroTargets({ calories: 1800, weightKg: 60 })).toEqual({ calories: 1800, protein: 120, carbs: 218, fat: 50 });
    expect(macroTargets({ calories: 1800, weightKg: 60, protein: 110 }).protein).toBe(110);
    const t = macroTargets({ calories: 1800, weightKg: 60, coach: { calories: 2000, carbs_g: 250 } });
    expect(t).toEqual({ calories: 2000, protein: 120, carbs: 250, fat: 56 });
    expect(macroTargets({})).toEqual({ calories: null, protein: null, carbs: null, fat: null });
  });
  it("agua", () => {
    expect(waterTarget(65)).toBe(2250);
    expect(waterTarget(30)).toBe(1500);
    expect(waterTarget(200)).toBe(5000);
    expect(waterTarget(null)).toBe(2000);
    expect(waterTarget(65, 3000)).toBe(3000);
  });
  it("totales y porcentajes", () => {
    const s = sumMacros([{ calories: 500, protein_g: 30 }, { calories: "320", carbs_g: 40, fat_g: null }]);
    expect(s).toMatchObject({ calories: 820, protein: 30, carbs: 40, fat: 0 });
    expect(s.has).toEqual({ calories: true, protein: true, carbs: true, fat: false });
    expect(pctOf(50, 200)).toBe(25);
    expect(pctOf(300, 200)).toBe(100);
    expect(pctOf(10, null)).toBe(0);
  });
  it("estado del día y semana", () => {
    expect(dayStatus(0, 1800)).toBe("none");
    expect(dayStatus(1700, 1800)).toBe("ok");
    expect(dayStatus(2100, 1800)).toBe("over");
    expect(dayStatus(1000, 1800)).toBe("under");
    const w = weekSeries([{ log_date: "2026-12-21", calories: 500 }, { log_date: "2026-12-21", calories: 300 }, { log_date: "2026-12-19", calories: null }], "2026-12-21");
    expect(w).toHaveLength(7);
    expect(w[0].date).toBe("2026-12-15");
    expect(w[6]).toEqual({ date: "2026-12-21", kcal: 800, logged: true });
    expect(w[4]).toEqual({ date: "2026-12-19", kcal: 0, logged: true });
    expect(w[5].logged).toBe(false);
  });
  it("hábitos: lista, propios del coach y racha", () => {
    expect(habitList(null).map((h) => h.id)).toEqual(["verduras", "proteina", "sueno", "fruta", "sin_alcohol"]);
    const id = customHabitId("  Caminar   30 min ");
    expect(id).toBe("x:Caminar 30 min");
    expect(habitLabel(id)).toBe("Caminar 30 min");
    expect(habitList(["fruta", id, "fruta"]).map((h) => h.label)).toEqual(["Comí fruta", "Caminar 30 min"]);
    const ids = ["a", "b", "c"];
    const logs = [
      { log_date: "2026-12-20", habit: "a" }, { log_date: "2026-12-20", habit: "b" },
      { log_date: "2026-12-19", habit: "a" }, { log_date: "2026-12-19", habit: "c" },
      { log_date: "2026-12-18", habit: "a" },
      { log_date: "2026-12-21", habit: "zz" },
    ];
    expect(habitStreak(logs, ids, "2026-12-21")).toBe(2);
    expect(habitStreak([...logs, { log_date: "2026-12-21", habit: "a" }, { log_date: "2026-12-21", habit: "b" }], ids, "2026-12-21")).toBe(3);
  });
  it("copiar comida y favoritos", () => {
    expect(mealCopy({ id: 1, description: " Arepa ", calories: "250", photo_path: "x" })).toEqual({ description: "Arepa", calories: 250, protein_g: null, carbs_g: null, fat_g: null });
    expect(sameMeal({ description: "Arepa con queso" }, { description: " arepa con QUESO" })).toBe(true);
  });
});
