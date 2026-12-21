import { describe, expect, it } from "vitest";
import { bpInfo, fieldValue, goalProgress, hrInfo, nearestPhotoSet } from "@/lib/measureExtras";

describe("medidas: salud, metas y fotos", () => {
  it("presión y pulso", () => {
    expect(bpInfo(118, 76).label).toBe("Normal");
    expect(bpInfo(125, 78).label).toBe("Elevada");
    expect(bpInfo(132, 70).label).toBe("Hipertensión etapa 1");
    expect(bpInfo(145, 95).label).toBe("Hipertensión etapa 2");
    expect(bpInfo(null, 80)).toBe(null);
    expect(hrInfo(55).tone).toBe("good");
    expect(hrInfo(105).label).toBe("Alto");
  });
  it("avance hacia la meta, bajando y subiendo", () => {
    expect(goalProgress({ start: 86, current: 82, target: 80 })).toMatchObject({ pct: 67, left: -2, done: false, down: true });
    expect(goalProgress({ start: 86, current: 79, target: 80 })).toMatchObject({ pct: 100, done: true });
    expect(goalProgress({ start: 60, current: 61.5, target: 63 })).toMatchObject({ pct: 50, done: false, down: false });
    expect(goalProgress({ start: null, current: 80, target: 80 }).done).toBe(true);
  });
  it("valor de cada medida", () => {
    expect(fieldValue("waist_cm", { waist_cm: 82 })).toBe(82);
    expect(fieldValue("arm_flex", { arm_flex_l_cm: 33 })).toBe(33);
  });
  it("foto más cercana a la fecha", () => {
    const sets = [{ taken_on: "2026-10-03", progress_photos: [{}] }, { taken_on: "2026-12-10", progress_photos: [{}] }, { taken_on: "2026-12-14", progress_photos: [] }];
    expect(nearestPhotoSet(sets, "2026-10-01").taken_on).toBe("2026-10-03");
    expect(nearestPhotoSet(sets, "2026-12-15").taken_on).toBe("2026-12-10");
    expect(nearestPhotoSet(sets, "2026-08-01")).toBe(null);
  });
});
