// Minimal GPX parser (no dependencies): distance, moving time, elevation gain and start time from <trkpt> points.

export type GpxSummary = {
  name: string | null;
  startDate: Date;
  distanceM: number;
  movingSeconds: number;
  elapsedSeconds: number;
  elevationGain: number;
  points: number;
};

const toRad = (d: number) => (d * Math.PI) / 180;

export function haversine(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// Uploaded files are untrusted. Everything here scans forward with indexOf: regular expressions spanning tags
// backtracked for minutes on crafted files and froze the whole server.

/** The first <name> inside the first <trk>, or null. */
function trackName(xml: string): string | null {
  const trk = xml.indexOf("<trk>");
  const open = trk < 0 ? -1 : xml.indexOf("<name>", trk + 5);
  const close = open < 0 ? -1 : xml.indexOf("</name>", open + 6);
  return close < 0 ? null : xml.slice(open + 6, close).replace(/<!\[CDATA\[|\]\]>/g, "").trim() || null;
}

/** Every <trkpt ...>...</trkpt> as [attributes, body], in one pass. */
function* trackPoints(xml: string): Generator<[string, string]> {
  let at = 0;
  for (;;) {
    const start = xml.indexOf("<trkpt", at);
    if (start < 0) return;
    at = start + 6;
    if (/\w/.test(xml.charAt(at))) continue; // some other tag that merely starts the same way
    const tagEnd = xml.indexOf(">", at);
    if (tagEnd < 0) return;
    const close = xml.indexOf("</trkpt>", tagEnd + 1);
    if (close < 0) return;
    yield [xml.slice(at, tagEnd), xml.slice(tagEnd + 1, close)];
    at = close + 8;
  }
}

export function parseGpx(xml: string): GpxSummary {
  const name = trackName(xml);
  const pts: { lat: number; lon: number; ele: number | null; t: number | null }[] = [];
  for (const [attrs, body] of trackPoints(xml)) {
    const lat = Number(/lat="([-\d.]+)"/.exec(attrs)?.[1] ?? NaN);
    const lon = Number(/lon="([-\d.]+)"/.exec(attrs)?.[1] ?? NaN);
    // Also drops values like "1.2.3", which would otherwise turn the whole distance into "not a number".
    if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) continue;
    const ele = Number(/<ele>([-\d.]+)<\/ele>/.exec(body)?.[1] ?? NaN);
    const time = /<time>([^<]+)<\/time>/.exec(body)?.[1];
    const t = time ? Date.parse(time) : NaN;
    pts.push({ lat, lon, ele: Number.isFinite(ele) ? ele : null, t: Number.isNaN(t) ? null : t });
  }
  if (pts.length < 2) throw new Error("No track points found in this GPX file.");

  let dist = 0;
  let moving = 0;
  let gain = 0;
  let lastEle: number | null = pts[0].ele;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const d = haversine(a.lat, a.lon, b.lat, b.lon);
    dist += d;
    if (a.t !== null && b.t !== null) {
      const dt = (b.t - a.t) / 1000;
      // Count as moving if faster than ~0.5 m/s; ignore absurd gaps (paused recording).
      if (dt > 0 && dt < 60 && d / dt > 0.5) moving += dt;
    }
    if (b.ele !== null && lastEle !== null && Math.abs(b.ele - lastEle) >= 2) {
      if (b.ele > lastEle) gain += b.ele - lastEle;
      lastEle = b.ele;
    } else if (b.ele !== null && lastEle === null) {
      lastEle = b.ele;
    }
  }
  const first = pts.find((p) => p.t !== null)?.t ?? null;
  const last = [...pts].reverse().find((p) => p.t !== null)?.t ?? null;
  const elapsed = first !== null && last !== null ? Math.round((last - first) / 1000) : 0;
  return {
    name,
    startDate: new Date(first ?? Date.now()),
    distanceM: Math.round(dist),
    movingSeconds: Math.round(moving || elapsed),
    elapsedSeconds: elapsed,
    elevationGain: Math.round(gain),
    points: pts.length,
  };
}
