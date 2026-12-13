import { describe, expect, it } from "vitest";
import { kindFromSport, parseFIT, parseGPX, parseTCX, unzipActivity } from "@/lib/activityFile";

// Arma un .FIT mínimo con un mensaje de sesión (como el que trae un reloj Garmin)
function fakeFit({ start, sport, ms, cm, kcal, avg, max }) {
  const fields = [[2, 4, start], [5, 1, sport], [8, 4, ms], [9, 4, cm], [11, 2, kcal], [16, 1, avg], [17, 1, max]];
  const rec = [];
  const u16 = (v) => [v & 255, (v >> 8) & 255];
  const u32 = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
  rec.push(0x40, 0, 0, ...u16(18), fields.length);
  fields.forEach(([n, s]) => rec.push(n, s, s === 1 ? 0 : s === 2 ? 0x84 : 0x86));
  rec.push(0x00);
  fields.forEach(([, s, v]) => rec.push(...(s === 1 ? [v] : s === 2 ? u16(v) : u32(v))));
  const head = [14, 0x20, ...u16(2000), ...u32(rec.length), 46, 70, 73, 84, 0, 0];
  return new Uint8Array([...head, ...rec, 0, 0]).buffer;
}

describe("archivo de Garmin", () => {
  it("lee el resumen de un .FIT", () => {
    const start = Math.floor(Date.UTC(2026, 11, 12, 14, 0) / 1000) - 631065600;
    const r = parseFIT(fakeFit({ start, sport: 1, ms: 45 * 60000, cm: 820000, kcal: 610, avg: 152, max: 178 }));
    expect(r).toMatchObject({ kind: "correr", minutes: 45, distanceM: 8200, avgHr: 152, maxHr: 178, calories: 610 });
    expect(r.doneOn).toBe("2026-12-12");
  });
  it("lee un .GPX", () => {
    const pt = (lat, t, hr) => `<trkpt lat="${lat}" lon="-75.5"><time>2026-12-12T13:${t}:00Z</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>${hr}</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>`;
    const r = parseGPX(`<gpx><trk><type>cycling</type><trkseg>${pt(6.2, "00", 120)}${pt(6.21, "30", 140)}</trkseg></trk></gpx>`);
    expect(r).toMatchObject({ kind: "bici", minutes: 30, avgHr: 130, maxHr: 140 });
    expect(r.distanceM).toBeGreaterThan(1100);
    expect(r.distanceM).toBeLessThan(1120);
  });
  it("lee un .TCX", () => {
    const lap = (sec, m, avg, max) => `<Lap StartTime="2026-12-12T13:00:00Z"><TotalTimeSeconds>${sec}</TotalTimeSeconds><DistanceMeters>${m}</DistanceMeters><Calories>100</Calories><AverageHeartRateBpm><Value>${avg}</Value></AverageHeartRateBpm><MaximumHeartRateBpm><Value>${max}</Value></MaximumHeartRateBpm></Lap>`;
    const r = parseTCX(`<Activities><Activity Sport="Running"><Id>2026-12-12T13:00:00Z</Id>${lap(600, 2000, 140, 160)}${lap(1200, 4000, 150, 175)}</Activity></Activities>`);
    expect(r).toMatchObject({ kind: "correr", minutes: 30, distanceM: 6000, avgHr: 147, maxHr: 175, calories: 200 });
  });
  it("saca el archivo de un .zip sin comprimir", async () => {
    const name = new TextEncoder().encode("act.gpx");
    const body = new TextEncoder().encode("hola");
    const u16 = (v) => [v & 255, (v >> 8) & 255];
    const u32 = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
    const local = [...u32(0x04034b50), 20, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(0), ...u32(body.length), ...u32(body.length), ...u16(name.length), 0, 0, ...name, ...body];
    const cd = [...u32(0x02014b50), 20, 0, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(0), ...u32(body.length), ...u32(body.length), ...u16(name.length), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(0), ...name];
    const eocd = [...u32(0x06054b50), 0, 0, 0, 0, 1, 0, 1, 0, ...u32(cd.length), ...u32(local.length), 0, 0];
    const r = await unzipActivity(new Uint8Array([...local, ...cd, ...eocd]));
    expect(r.ext).toBe("gpx");
    expect(new TextDecoder().decode(r.data)).toBe("hola");
  });
  it("tipos", () => {
    expect(kindFromSport("hiking")).toBe("caminar");
    expect(kindFromSport(10)).toBe("gym");
    expect(kindFromSport("Biking")).toBe("bici");
    expect(kindFromSport("yoga")).toBe("otro");
  });
});
