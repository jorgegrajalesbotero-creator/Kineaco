import { describe, expect, it } from "vitest";
import { cleanBarcode, foodAsItem, isBarcode, normalize, offFood, optionAsMeal, optionText, planDayTotals, portionMacros, portionOptions, sanitizePlan, searchIcbf } from "@/lib/foods";
import { ICBF_FOODS } from "@/lib/foodsIcbf";

describe("alimentos", () => {
  it("tabla del ICBF bien formada", () => {
    expect(ICBF_FOODS.length).toBeGreaterThan(250);
    const codes = new Set();
    for (const r of ICBF_FOODS) {
      expect(r).toHaveLength(7);
      expect(codes.has(r[0])).toBe(false);
      codes.add(r[0]);
      for (const v of r.slice(2, 6)) expect(Number.isFinite(v) && v >= 0).toBe(true);
    }
  });
  it("busca sin tildes y prioriza lo que empieza igual", () => {
    expect(normalize("  Fríjol  ROJO ")).toBe("frijol rojo");
    const r = searchIcbf("arroz");
    expect(r[0].name.startsWith("Arroz")).toBe(true);
    expect(searchIcbf("pechuga pollo").every((f) => normalize(f.name).includes("pechuga"))).toBe(true);
    expect(searchIcbf("frijol cocido").length).toBeGreaterThan(0);
    expect(searchIcbf("a")).toEqual([]);
  });
  it("producto de Open Food Facts", () => {
    const f = offFood({ code: "770", product_name: "Galletas", brands: "Noel, X", nutriments: { "energy-kcal_100g": 480.4, proteins_100g: 6, carbohydrates_100g: 70, fat_100g: 19 }, serving_quantity: 30 });
    expect(f).toMatchObject({ source: "off", name: "Galletas · Noel", serving: 30 });
    expect(f.per100.kcal).toBe(480);
    expect(offFood({ product_name: "X", nutriments: { energy_100g: 1000 } }).per100.kcal).toBe(239);
    expect(offFood({ product_name: "X", nutriments: {} })).toBe(null);
  });
  it("código de barras", () => {
    expect(cleanBarcode("770 123-4567890")).toBe("7701234567890");
    expect(isBarcode("7701234567890")).toBe(true);
    expect(isBarcode("123")).toBe(false);
  });
  it("porciones", () => {
    const arroz = searchIcbf("arroz blanco cocido")[0];
    expect(portionMacros(arroz, 160)).toEqual({ calories: 258, protein_g: 3.7, carbs_g: 52, fat_g: 3.4 });
    expect(portionMacros(arroz, 0)).toBe(null);
    expect(portionOptions(arroz)[0].label).toContain("1 taza");
    expect(portionOptions({ source: "off", name: "x", serving: 30, per100: {} })[0].grams).toBe(30);
  });
  it("plan de comidas", () => {
    const plan = sanitizePlan({
      desayuno: [
        { title: "", items: [{ name: "Huevo", grams: 100, kcal: 145, p: 13, c: 0, f: 10.4 }, { name: "  ", kcal: 5 }] },
        { title: "Opción 2", items: [] },
      ],
      almuerzo: [{ items: [{ name: "Arroz", kcal: "200", p: 4 }] }],
      cena: [],
      raro: [{ items: [{ name: "x" }] }],
    });
    expect(Object.keys(plan)).toEqual(["desayuno", "almuerzo"]);
    expect(plan.desayuno).toHaveLength(2);
    expect(plan.desayuno[0].items).toHaveLength(1);
    expect(planDayTotals(plan)).toEqual({ kcal: 345, p: 17, c: 0, f: 10.4 });
    expect(optionText(plan.desayuno[0])).toBe("Huevo (100 g)");
    expect(optionAsMeal(plan.almuerzo[0])).toEqual({ description: "Arroz", calories: 200, protein_g: 4, carbs_g: null, fat_g: null });
    const item = foodAsItem(searchIcbf("arroz blanco cocido")[0], 160);
    expect(item).toMatchObject({ grams: 160, kcal: 258 });
  });
});
