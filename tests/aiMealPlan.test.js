import { describe, expect, it } from "vitest";
import { PLAN_TOOL, allergyWords, examplesText, foodCatalog, planFromAi, studentBrief, systemPrompt, userPrompt } from "@/lib/aiMealPlan";

describe("borrador con IA", () => {
  it("datos del alumno sin nombre y con alergias marcadas", () => {
    const b = studentBrief({ targets: { calories: 1850, protein: 120, carbs: 200, fat: 51 }, intake: { diet_type: "sin_cerdo", meals_per_day: 5, food_allergies: "maní", needs_nutritionist: true } });
    expect(b).toContain("1850 kcal");
    expect(b).toContain("no come cerdo");
    expect(b).toContain("NUNCA incluir): maní");
    expect(b).toContain("nutricionista");
  });
  it("pedido con reglas del coach, ejemplos y catálogo", () => {
    expect(systemPrompt({ coachRules: "Siempre arepa al desayuno" })).toContain("Siempre arepa");
    expect(systemPrompt({})).not.toContain("Reglas del entrenador");
    const ex = examplesText([{ desayuno: [{ title: "", items: [{ name: "Huevo", grams: 100 }] }] }]);
    expect(ex).toContain("Desayuno: Huevo 100 g");
    expect(userPrompt({ brief: "x", examples: ex })).toContain("A009|Arroz blanco, cocido");
    expect(foodCatalog().split("\n").length).toBeGreaterThan(250);
    expect(Object.keys(PLAN_TOOL.input_schema.properties.meals.properties)).toEqual(["desayuno", "almuerzo", "cena", "snack"]);
  });
  it("respuesta: valores del ICBF, quita códigos falsos y alergias, avisa calorías", () => {
    expect(allergyWords("Maní, lactosa y")).toEqual(["mani", "lactosa"]);
    const r = planFromAi({
      note: "Tome agua",
      meals: {
        desayuno: [{ title: "", items: [{ code: "J003", grams: 100 }, { code: "ZZZ9", grams: 50 }, { code: "T029", grams: 30 }] }],
        almuerzo: [{ items: [{ code: "a009", grams: 160 }, { code: "F086", grams: 5000 }] }],
      },
    }, { allergies: "maní", targetKcal: 1850 });
    expect(r.plan.desayuno[0].items.map((i) => i.name)).toEqual(["Huevo cocido"]);
    expect(r.plan.almuerzo[0].items[0]).toMatchObject({ grams: 160, kcal: 258 });
    expect(r.day.kcal).toBe(403);
    expect(r.warnings.join(" ")).toContain("2 alimentos");
    expect(r.warnings.join(" ")).toContain("alergias");
    expect(r.warnings.join(" ")).toContain("menos de 1200");
    expect(planFromAi({}).warnings.join(" ")).toContain("no devolvió");
  });
});
