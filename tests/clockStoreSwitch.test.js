import { describe, expect, it } from "vitest";
import { getClock, isFinished, openClock, resetClock, startClock, stopAlarm, switchToPending } from "@/lib/clockStore";

const T1 = { mode: "tabata", work: 20, rest: 10, rounds: 2 };
const T2 = { mode: "tabata", work: 40, rest: 20, rounds: 3 };

describe("reloj: un intermitente detrás de otro", () => {
  it("si el anterior terminó, se abre el nuevo sin cerrarlo a mano", () => {
    resetClock();
    openClock({ preset: T1, dayLabel: "Lunes" });
    startClock();
    // Lo damos por terminado: corrió más que su duración
    const s = getClock();
    s.run.startedAt -= 10 * 60 * 1000;
    expect(isFinished(getClock())).toBe(true);
    openClock({ preset: T2, dayLabel: "Lunes" });
    expect(getClock().run).toBe(null);
    expect(getClock().configs.tabata.work).toBe(40);
  });
  it("si el otro sigue corriendo, ofrece cambiar y cambia con un toque", () => {
    resetClock();
    openClock({ preset: T1, dayLabel: "Lunes" });
    startClock();
    openClock({ preset: T2, dayLabel: "Lunes" });
    expect(getClock().run).not.toBe(null);
    expect(getClock().pending).not.toBe(null);
    switchToPending();
    expect(getClock().run).toBe(null);
    expect(getClock().pending).toBe(null);
    expect(getClock().configs.tabata.work).toBe(40);
  });
  it("al apagar la alarma el reloj se cierra", () => {
    resetClock();
    openClock({ preset: T1 });
    startClock();
    stopAlarm();
    expect(getClock().run).toBe(null);
    expect(getClock().open).toBe(false);
  });
});
