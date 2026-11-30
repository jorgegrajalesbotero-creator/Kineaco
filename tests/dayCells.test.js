import { describe, expect, it } from "vitest";
import { dayRowsAfterAllDays, dayRowsToSave, hasDayValues, withDayCells } from "@/lib/dayCells";

const cells = [{ routine_id: "lun", exercise_id: "sq", week_index: 2, value: 85, reps: null, sets: 4 }];

describe("valores solo de un día", () => {
  it("mandan solo en su rutina y su semana", () => {
    const map = { sq: { value_type: "kg", value: 80, reps: "8", sets: 3 } };
    expect(withDayCells(map, cells, "lun", 2).sq).toMatchObject({ value: 85, reps: "8", sets: 4, dayOnly: true });
    expect(withDayCells(map, cells, "jue", 2).sq.value).toBe(80);
    expect(withDayCells(map, cells, "lun", 3).sq.value).toBe(80);
    expect(map.sq.value).toBe(80); // no cambia el mapa original
  });
  it("sirve aunque el plan no tenga valores de ese ejercicio", () => {
    expect(withDayCells({}, cells, "lun", 2).sq).toMatchObject({ value: 85, sets: 4 });
    expect(hasDayValues(cells, "lun", "sq", 2)).toBe(true);
    expect(hasDayValues(cells, "jue", "sq", 2)).toBe(false);
  });
  it("guardar solo este día conserva lo que no se tocó", () => {
    const rows = dayRowsToSave({ existing: cells, planId: "p", routineId: "lun", exerciseId: "sq", weeks: [2, 3], changed: { kg: false, reps: true, sets: false }, kg: null, sets: null, reps: "10" });
    expect(rows).toEqual([
      { plan_id: "p", routine_id: "lun", exercise_id: "sq", week_index: 2, value: 85, reps: "10", sets: 4 },
      { plan_id: "p", routine_id: "lun", exercise_id: "sq", week_index: 3, value: null, reps: "10", sets: null },
    ]);
  });
  it("cambiar en todos los días quita lo propio del día solo en lo que se tocó", () => {
    const r = dayRowsAfterAllDays({ existing: cells, weeks: [2], changed: { kg: true, reps: false, sets: false } });
    expect(r.weeks).toEqual([2]);
    expect(r.keep).toEqual([{ ...cells[0], value: null }]);
    const r2 = dayRowsAfterAllDays({ existing: cells, weeks: [2], changed: { kg: true, reps: false, sets: true } });
    expect(r2.keep).toEqual([]);
  });
});
