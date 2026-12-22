import { describe, expect, it } from "vitest";
import { INTAKE_DIETS, intakeHasAlert, intakeLabel, intakeNeedsNutritionist } from "@/lib/intake";

describe("ficha de ingreso", () => {
  it("condición que requiere nutricionista", () => {
    expect(intakeNeedsNutritionist({ needs_nutritionist: true })).toBe(true);
    expect(intakeNeedsNutritionist({ needs_nutritionist: false })).toBe(false);
    expect(intakeNeedsNutritionist(null)).toBe(false);
    expect(intakeHasAlert({ needs_nutritionist: true })).toBe(false);
  });
  it("tipos de alimentación", () => {
    expect(intakeLabel(INTAKE_DIETS, "sin_cerdo")).toBe("Sin cerdo");
    expect(INTAKE_DIETS.map((d) => d.key)).toEqual(["todo", "vegetariana", "vegana", "sin_cerdo", "otra"]);
  });
});
