// Lee el archivo de un entrenamiento exportado de Garmin Connect (o de otro reloj) y saca el resumen:
// tipo, fecha, minutos, distancia, pulso promedio y máximo, calorías.
// Sirve con .fit, .gpx, .tcx y el .zip que baja "Exportar original" de Garmin Connect.
// Todo se lee en el celular del alumno: el archivo no se sube a ningún lado, solo el resumen.

const FIT_EPOCH = 631065600; // 31-dic-1989 en segundos Unix (así cuentan los relojes Garmin)

// Deporte del archivo → tipo de entreno extra de Kineaco
export function kindFromSport(s) {
  const v = String(s ?? "").toLowerCase();
  if (v === "1" || /run/.test(v)) return "correr";
  if (v === "2" || /cycl|bik|ride/.test(v)) return "bici";
  if (v === "5" || /swim/.test(v)) return "nadar";
  if (v === "11" || v === "17" || /walk|hik/.test(v)) return "caminar";
  if (v === "4" || v === "10" || /strength|training|fitness|cardio|gym/.test(v)) return "gym";
  if (/soccer|football|tennis|basket|padel|sport/.test(v)) return "deporte";
  return "otro";
}

const pad = (n) => String(n).padStart(2, "0");
const localDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function finish({ sport, start, seconds, meters, avgHr, maxHr, calories }) {
  if (!seconds && !meters) throw new Error("El archivo no trae la duración ni la distancia del entrenamiento.");
  return {
    kind: kindFromSport(sport),
    doneOn: start && !Number.isNaN(start.getTime()) ? localDay(start) : null,
    minutes: seconds ? Math.max(1, Math.min(600, Math.round(seconds / 60))) : null,
    distanceM: meters ? Math.round(meters) : null,
    avgHr: avgHr ? Math.round(avgHr) : null,
    maxHr: maxHr ? Math.round(maxHr) : null,
    calories: calories ? Math.round(calories) : null,
  };
}

// ---------- FIT (binario de Garmin) ----------
export function parseFIT(buffer) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headerSize = bytes[0];
  const sig = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  if (sig !== ".FIT") throw new Error("No es un archivo .FIT válido.");
  const end = Math.min(bytes.length, headerSize + view.getUint32(4, true));
  const defs = {};
  let p = headerSize;
  let session = null;
  const read = (pos, size, le) => (size === 1 ? view.getUint8(pos) : size === 2 ? view.getUint16(pos, le) : size === 4 ? view.getUint32(pos, le) : null);
  const INVALID = { 1: 0xff, 2: 0xffff, 4: 0xffffffff };
  while (p < end) {
    const h = bytes[p++];
    if (h & 0x80) {
      // Mensaje con hora comprimida: siempre es de datos
      const def = defs[(h >> 5) & 3];
      if (!def) break;
      p += def.size;
      continue;
    }
    const local = h & 0x0f;
    if (h & 0x40) {
      const dev = h & 0x20;
      const le = bytes[p + 1] === 0;
      const global = le ? view.getUint16(p + 2, true) : view.getUint16(p + 2, false);
      const n = bytes[p + 4];
      p += 5;
      const fields = [];
      let size = 0;
      for (let i = 0; i < n; i++) {
        fields.push({ num: bytes[p], size: bytes[p + 1] });
        size += bytes[p + 1];
        p += 3;
      }
      if (dev) {
        const nd = bytes[p++];
        for (let i = 0; i < nd; i++) { size += bytes[p + 1]; p += 3; }
      }
      defs[local] = { global, le, fields, size };
    } else {
      const def = defs[local];
      if (!def) break;
      if (def.global === 18 && !session) {
        const v = {};
        let q = p;
        def.fields.forEach((f) => {
          const x = read(q, f.size, def.le);
          if (x != null && x !== INVALID[f.size]) v[f.num] = x;
          q += f.size;
        });
        session = v;
      }
      p += def.size;
    }
  }
  if (!session) throw new Error("El archivo no trae el resumen del entrenamiento.");
  return finish({
    sport: session[5],
    start: session[2] != null ? new Date((session[2] + FIT_EPOCH) * 1000) : null,
    seconds: (session[8] ?? session[7] ?? 0) / 1000,
    meters: (session[9] ?? 0) / 100,
    avgHr: session[16],
    maxHr: session[17],
    calories: session[11],
  });
}

// ---------- GPX y TCX (texto) ----------
const toRad = (x) => (x * Math.PI) / 180;
function haversine(a, b) {
  const R = 6371000;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

export function parseGPX(text) {
  const pts = [];
  const re = /<trkpt\b([^>]*)>([\s\S]*?)<\/trkpt>/g;
  let m;
  while ((m = re.exec(text))) {
    const lat = Number(/lat="([^"]+)"/.exec(m[1])?.[1]);
    const lon = Number(/lon="([^"]+)"/.exec(m[1])?.[1]);
    const time = /<time>([^<]+)<\/time>/.exec(m[2])?.[1];
    const hr = Number(/<(?:\w+:)?hr>(\d+)</.exec(m[2])?.[1]) || null;
    pts.push({ lat, lon, t: time ? new Date(time) : null, hr });
  }
  if (pts.length < 2) throw new Error("El archivo .GPX no trae el recorrido.");
  let meters = 0;
  for (let i = 1; i < pts.length; i++) if (Number.isFinite(pts[i].lat) && Number.isFinite(pts[i - 1].lat)) meters += haversine(pts[i - 1], pts[i]);
  const times = pts.map((x) => x.t).filter((t) => t && !Number.isNaN(t.getTime()));
  const hrs = pts.map((x) => x.hr).filter(Boolean);
  return finish({
    sport: /<type>([^<]+)<\/type>/.exec(text)?.[1],
    start: times[0] || null,
    seconds: times.length > 1 ? (times[times.length - 1] - times[0]) / 1000 : 0,
    meters,
    avgHr: hrs.length ? hrs.reduce((s, x) => s + x, 0) / hrs.length : null,
    maxHr: hrs.length ? Math.max(...hrs) : null,
  });
}

export function parseTCX(text) {
  const laps = [...text.matchAll(/<Lap\b[^>]*>([\s\S]*?)<\/Lap>/g)].map((m) => m[1]);
  if (!laps.length) throw new Error("El archivo .TCX no trae el resumen del entrenamiento.");
  let seconds = 0, meters = 0, calories = 0, hrWeighted = 0, hrTime = 0, maxHr = 0;
  laps.forEach((l) => {
    const sec = Number(/<TotalTimeSeconds>([^<]+)</.exec(l)?.[1]) || 0;
    seconds += sec;
    meters += Number(/<DistanceMeters>([^<]+)</.exec(l)?.[1]) || 0;
    calories += Number(/<Calories>([^<]+)</.exec(l)?.[1]) || 0;
    const avg = Number(/<AverageHeartRateBpm>\s*<Value>(\d+)</.exec(l)?.[1]) || 0;
    if (avg) { hrWeighted += avg * sec; hrTime += sec; }
    maxHr = Math.max(maxHr, Number(/<MaximumHeartRateBpm>\s*<Value>(\d+)</.exec(l)?.[1]) || 0);
  });
  const start = /<Id>([^<]+)<\/Id>/.exec(text)?.[1] || /<Lap\b[^>]*StartTime="([^"]+)"/.exec(text)?.[1];
  return finish({
    sport: /<Activity\b[^>]*Sport="([^"]+)"/.exec(text)?.[1],
    start: start ? new Date(start) : null,
    seconds, meters, calories,
    avgHr: hrTime ? hrWeighted / hrTime : null,
    maxHr: maxHr || null,
  });
}

// ---------- ZIP de Garmin Connect ("Exportar original") ----------
async function inflateRaw(data) {
  if (typeof DecompressionStream === "undefined") throw new Error("Este navegador no puede abrir el .zip. Descomprímalo y suba el archivo .FIT.");
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function unzipActivity(buffer) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("El .zip está dañado.");
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  for (let i = 0; i < count; i++) {
    if (view.getUint32(p, true) !== 0x02014b50) break;
    const method = view.getUint16(p + 10, true);
    const compSize = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const localOff = view.getUint32(p + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    const ext = name.toLowerCase().split(".").pop();
    if (!["fit", "gpx", "tcx"].includes(ext)) continue;
    const start = localOff + 30 + view.getUint16(localOff + 26, true) + view.getUint16(localOff + 28, true);
    const raw = bytes.subarray(start, start + compSize);
    const data = method === 0 ? raw : method === 8 ? await inflateRaw(raw) : null;
    if (!data) throw new Error("El .zip usa una compresión que no podemos abrir.");
    return { ext, data };
  }
  throw new Error("El .zip no trae un archivo .FIT, .GPX ni .TCX.");
}

// Archivo elegido por el alumno → resumen
export async function readActivityFile(file) {
  if (file.size > 25 * 1024 * 1024) throw new Error("El archivo es muy grande (máximo 25 MB).");
  let ext = String(file.name || "").toLowerCase().split(".").pop();
  let data = new Uint8Array(await file.arrayBuffer());
  if (ext === "zip") ({ ext, data } = await unzipActivity(data));
  if (ext === "fit") return parseFIT(data);
  const text = new TextDecoder().decode(data);
  if (ext === "gpx") return parseGPX(text);
  if (ext === "tcx") return parseTCX(text);
  throw new Error("Suba un archivo .FIT, .GPX, .TCX o el .zip de Garmin Connect.");
}
