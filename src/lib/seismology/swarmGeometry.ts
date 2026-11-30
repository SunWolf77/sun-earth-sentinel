import { haversineKm } from "@/lib/seismology/sameEvent";
import { fetchAleutianRadius, inAleutians } from "@/lib/feeds/alaskaCatalog";

/**
 * Local USGS catalog around one origin.
 * Epicenter line, depth, and whether time or depth runs along that line.
 * Catalog locations only. Not a fault name and not a rupture model.
 */

export type SwarmQuake = {
  id: string;
  lat: number;
  lon: number;
  depthKm: number;
  mag: number | null;
  time: number;
  place: string;
  /** km east of the centroid */
  x: number;
  /** km north of the centroid */
  y: number;
  /** km along the long axis. Positive is toward `azimuth`. */
  along: number;
};

export type SwarmRead = {
  n: number;
  capped: boolean;
  radiusKm: number;
  magMin: number | null;
  magMax: number | null;
  nM3: number;
  nM4: number;
  depthMin: number;
  depthMax: number;
  depthMedian: number;
  /** Long-axis length ÷ short-axis length. 1 = round. */
  axisRatio: number | null;
  /** Degrees clockwise from north, for the positive along-axis end. */
  azimuth: number | null;
  alongDepthR: number | null;
  alongTimeR: number | null;
  sentence: string;
  /** Burst, one patch or two, and whether the newest events left it. */
  sequence: string;
  points: SwarmQuake[];
  /** ak = Alaska Earthquake Center reviewed origins. */
  authority?: "ak" | "usgs";
};

type RawFeature = {
  id?: string;
  geometry?: { coordinates?: number[] };
  properties?: { mag?: number | null; time?: number | null; place?: string | null };
};

function corr(a: number[], b: number[]): number | null {
  const n = a.length;
  if (n < 8) return null;
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < n; i++) {
    ma += a[i]!;
    mb += b[i]!;
  }
  ma /= n;
  mb /= n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    const xa = a[i]! - ma;
    const xb = b[i]! - mb;
    num += xa * xb;
    da += xa * xa;
    db += xb * xb;
  }
  if (da < 1e-9 || db < 1e-9) return null;
  return num / Math.sqrt(da * db);
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

function sequenceNote(points: SwarmQuake[]): string {
  if (points.length < 12) return "";
  const layout = layoutOf(points);
  const sorted = [...layout.core].sort((a, b) => a.time - b.time);
  if (sorted.length < 8) return layout.lead;

  const hours = (sorted[sorted.length - 1]!.time - sorted[0]!.time) / 3_600_000;
  let peak = 1;
  let i = 0;
  for (let j = 0; j < sorted.length; j++) {
    while (sorted[j]!.time - sorted[i]!.time > 3_600_000) i++;
    peak = Math.max(peak, j - i + 1);
  }
  const meanPerHour = sorted.length / Math.max(hours, 1 / 60);
  const span = hours < 48 ? `${Math.max(1, Math.round(hours))} hours` : `${(hours / 24).toFixed(1)} days`;
  const burst =
    peak >= 8 && peak >= meanPerHour * 3
      ? `The busiest hour in the patch has ${peak} events. The rest of that window is quieter.`
      : `No single hour in the patch stands far above the rest. The busiest has ${peak}.`;

  const knots = twoKnots(layout.core);
  const knotsBit =
    layout.lead
      ? ""
      : knots && knots.km >= 1.2
        ? `Two knots sit ${knots.km.toFixed(1)} km apart, ${knots.n1} and ${knots.n2} events.`
        : "One patch, not two separate knots.";

  const cut = Math.floor(sorted.length * 0.75);
  const older = sorted.slice(0, Math.max(1, cut));
  const newer = sorted.slice(Math.max(1, cut));
  const cen = (arr: SwarmQuake[]) => {
    let x = 0;
    let y = 0;
    for (const p of arr) {
      x += p.x;
      y += p.y;
    }
    return { x: x / arr.length, y: y / arr.length };
  };
  const a = cen(older);
  const b = cen(newer);
  const shift = Math.hypot(b.x - a.x, b.y - a.y);
  const step =
    newer.length >= 3 && shift >= 4
      ? `Inside the patch, the newest quarter sits ${shift.toFixed(0)} km toward ${Math.round(bearing(b.x - a.x, b.y - a.y))}°.`
      : "The newest events are still inside that same patch.";

  return [layout.lead, `The patch runs ${span}.`, burst, knotsBit, step].filter(Boolean).join(" ");
}

/**
 * The search box is not the patch. A large origin, or one earlier event,
 * can sit tens of kilometres from the tight group and still fall inside the box.
 */
function layoutOf(points: SwarmQuake[]): { lead: string; core: SwarmQuake[] } {
  const main = points.reduce((a, b) => ((b.mag ?? -9) > (a.mag ?? -9) ? b : a));
  const rest = points.filter((p) => p.id !== main.id);
  if (rest.length < 8) return { lead: "", core: points };
  let cx = 0;
  let cy = 0;
  for (const p of rest) {
    cx += p.x;
    cy += p.y;
  }
  cx /= rest.length;
  cy /= rest.length;
  const away = (p: SwarmQuake) => Math.hypot(p.x - cx, p.y - cy);
  const ranked = [...rest].sort((a, b) => away(a) - away(b));
  const p75 = away(ranked[Math.floor(ranked.length * 0.75)]!);
  const gate = Math.max(40, p75 * 2);
  const outside = rest.filter((p) => away(p) > gate);
  const core = rest.filter((p) => away(p) <= gate);
  const mainD = Math.hypot(main.x - cx, main.y - cy);
  const bits: string[] = [];
  if (mainD > gate) {
    const deg = Math.round(bearing(cx - main.x, cy - main.y));
    bits.push(
      `The M${(main.mag ?? 0).toFixed(1)} origin sits ${mainD.toFixed(0)} km from the aftershock patch, toward ${deg}°. The patch is the tight group, not that origin.`,
    );
  } else {
    core.push(main);
  }
  if (outside.length) {
    const far = [...outside].sort((a, b) => away(b) - away(a))[0]!;
    const hours = Math.round((main.time - far.time) / 3_600_000);
    const when =
      hours >= 2
        ? `, ${hours} h before the largest shock`
        : hours <= -2
          ? `, ${-hours} h after the largest shock`
          : "";
    bits.push(
      `${outside.length === 1 ? "One event is" : `${outside.length} events are`} outside that patch. The farthest is M${far.mag != null ? far.mag.toFixed(1) : "–"} at ${far.depthKm.toFixed(0)} km depth, ${away(far).toFixed(0)} km from the patch${when}. It is in the search box, not in the patch.`,
    );
  }
  return { lead: bits.join(" "), core: core.length >= 8 ? core : points };
}

function twoKnots(points: SwarmQuake[]): { km: number; n1: number; n2: number } | null {
  if (points.length < 12) return null;
  let best = -1;
  let ia = 0;
  let ib = 1;
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const d =
        (points[i]!.x - points[j]!.x) ** 2 + (points[i]!.y - points[j]!.y) ** 2;
      if (d > best) {
        best = d;
        ia = i;
        ib = j;
      }
    }
  }
  let ax = points[ia]!.x;
  let ay = points[ia]!.y;
  let bx = points[ib]!.x;
  let by = points[ib]!.y;
  let n1 = 0;
  let n2 = 0;
  for (let iter = 0; iter < 8; iter++) {
    let sx1 = 0;
    let sy1 = 0;
    let sx2 = 0;
    let sy2 = 0;
    n1 = 0;
    n2 = 0;
    for (const p of points) {
      const d1 = (p.x - ax) ** 2 + (p.y - ay) ** 2;
      const d2 = (p.x - bx) ** 2 + (p.y - by) ** 2;
      if (d1 <= d2) {
        sx1 += p.x;
        sy1 += p.y;
        n1++;
      } else {
        sx2 += p.x;
        sy2 += p.y;
        n2++;
      }
    }
    if (n1 === 0 || n2 === 0) return null;
    ax = sx1 / n1;
    ay = sy1 / n1;
    bx = sx2 / n2;
    by = sy2 / n2;
  }
  const floor = Math.max(8, Math.round(points.length * 0.15));
  if (n1 < floor || n2 < floor) return null;
  return { km: Math.hypot(ax - bx, ay - by), n1, n2 };
}

function bearing(ex: number, ey: number): number {
  const deg = (Math.atan2(ex, ey) * 180) / Math.PI;
  return (deg + 360) % 360;
}

export function readSwarm(raw: SwarmQuake[], radiusKm: number, capped: boolean): SwarmRead {
  const points = raw.filter(
    (p) => Number.isFinite(p.lat) && Number.isFinite(p.lon) && Number.isFinite(p.depthKm),
  );
  const n = points.length;
  const mags = points.map((p) => p.mag).filter((m): m is number => m != null && Number.isFinite(m));
  const empty: SwarmRead = {
    n,
    capped,
    radiusKm,
    magMin: mags.length ? Math.min(...mags) : null,
    magMax: mags.length ? Math.max(...mags) : null,
    nM3: mags.filter((m) => m >= 3).length,
    nM4: mags.filter((m) => m >= 4).length,
    depthMin: 0,
    depthMax: 0,
    depthMedian: 0,
    axisRatio: null,
    azimuth: null,
    alongDepthR: null,
    alongTimeR: null,
    sentence:
      n === 0
        ? `No catalog events within ${radiusKm} km in this window.`
        : `Only ${n} event${n === 1 ? "" : "s"} within ${radiusKm} km. Not enough to describe a shape.`,
    sequence: "",
    points,
  };
  if (n < 5) return empty;

  let lat0 = 0;
  let lon0 = 0;
  for (const p of points) {
    lat0 += p.lat;
    lon0 += p.lon;
  }
  lat0 /= n;
  lon0 /= n;
  const kx = 111.195 * Math.cos((lat0 * Math.PI) / 180);
  let cxx = 0;
  let cyy = 0;
  let cxy = 0;
  for (const p of points) {
    p.x = (p.lon - lon0) * kx;
    p.y = (p.lat - lat0) * 111.195;
    cxx += p.x * p.x;
    cyy += p.y * p.y;
    cxy += p.x * p.y;
  }
  cxx /= n;
  cyy /= n;
  cxy /= n;
  const tr = cxx + cyy;
  const det = cxx * cyy - cxy * cxy;
  const disc = Math.sqrt(Math.max(0, (tr * tr) / 4 - det));
  const l1 = tr / 2 + disc;
  const l2 = Math.max(0, tr / 2 - disc);
  let ex = cxy;
  let ey = l1 - cxx;
  if (Math.abs(ex) + Math.abs(ey) < 1e-9) {
    ex = 1;
    ey = 0;
  }
  const norm = Math.hypot(ex, ey) || 1;
  ex /= norm;
  ey /= norm;
  const azimuth = bearing(ex, ey);
  // A perfect line has no short axis. Treat that as a line, not as a missing shape.
  const axisRatio = l1 < 1e-4 ? 1 : l2 < 1e-4 * l1 ? 20 : Math.sqrt(l1 / l2);
  for (const p of points) p.along = p.x * ex + p.y * ey;

  const depths = points.map((p) => p.depthKm);
  const along = points.map((p) => p.along);
  const times = points.map((p) => p.time);
  const alongDepthR = corr(along, depths);
  const alongTimeR = corr(along, times);
  const depthMin = Math.min(...depths);
  const depthMax = Math.max(...depths);
  const depthMedian = median(depths);
  const sortedD = [...depths].sort((a, b) => a - b);
  const q = (p: number) => sortedD[Math.min(n - 1, Math.max(0, Math.round((n - 1) * p)))]!;
  const depthP25 = q(0.25);
  const depthP75 = q(0.75);
  const magMin = mags.length ? Math.min(...mags) : null;
  const magMax = mags.length ? Math.max(...mags) : null;
  const spread = Math.sqrt(l1);

  const shape =
    spread < 0.4
      ? "all in one spot"
      : axisRatio >= 8
        ? `a line along ${Math.round(azimuth)}°`
        : axisRatio >= 2
          ? `elongated ${axisRatio.toFixed(1)}× along ${Math.round(azimuth)}°`
          : axisRatio >= 1.4
            ? `weakly elongated along ${Math.round(azimuth)}°`
            : "a clump with no clear line";
  const magBit =
    magMin != null && magMax != null ? `M${magMin.toFixed(1)}–M${magMax.toFixed(1)}` : "magnitude unset";
  let motion = "";
  if (alongTimeR != null && Math.abs(alongTimeR) >= 0.45) {
    const toward = alongTimeR > 0 ? Math.round(azimuth) : Math.round((azimuth + 180) % 360);
    motion += ` Later events sit toward ${toward}°.`;
  } else if (n >= 12) {
    motion += " Time does not march along the line.";
  }
  if (alongDepthR != null && Math.abs(alongDepthR) >= 0.45) {
    const toward = alongDepthR > 0 ? Math.round(azimuth) : Math.round((azimuth + 180) % 360);
    motion += ` Deeper toward ${toward}°.`;
  } else if (n >= 12 && depthP75 - depthP25 <= 3) {
    motion += " Depth stays in one band.";
  }
  const sentence =
    `${n} events within ${radiusKm} km, ${magBit}. Epicenters form ${shape}. ` +
    `Depths mostly ${depthP25.toFixed(1)}–${depthP75.toFixed(1)} km, median ${depthMedian.toFixed(1)} ` +
    `(full range ${depthMin.toFixed(1)}–${depthMax.toFixed(1)}).${motion} ` +
    `Catalog locations only — not a fault name and not a rupture model.` +
    (capped ? " The query stopped at 2000 events." : "");

  return {
    n,
    capped,
    radiusKm,
    magMin,
    magMax,
    nM3: mags.filter((m) => m >= 3).length,
    nM4: mags.filter((m) => m >= 4).length,
    depthMin,
    depthMax,
    depthMedian,
    axisRatio,
    azimuth,
    alongDepthR,
    alongTimeR,
    sentence,
    sequence: sequenceNote(points),
    points,
  };
}

const WEEK_FEED = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_week.geojson";
const WEEK_MS = 8 * 86_400_000;

function toQuakes(features: RawFeature[], lat: number, lon: number, radiusKm: number): SwarmQuake[] {
  const quakes: SwarmQuake[] = [];
  for (const f of features) {
    const c = f.geometry?.coordinates;
    if (!c || c.length < 2) continue;
    const [elon, elat, depth] = c;
    const time = f.properties?.time ?? null;
    if (elat == null || elon == null || time == null) continue;
    if (haversineKm(lat, lon, elat, elon) > radiusKm) continue;
    quakes.push({
      id: String(f.id ?? `${elat},${elon},${time}`),
      lat: elat,
      lon: elon,
      depthKm: Number.isFinite(depth) ? depth! : 0,
      mag: f.properties?.mag ?? null,
      time,
      place: f.properties?.place || "",
      x: 0,
      y: 0,
      along: 0,
    });
  }
  return quakes;
}

function keepSequence(quakes: SwarmQuake[], seedTime: number): SwarmQuake[] {
  const start = seedTime - 48 * 3_600_000;
  return quakes.filter((q) => q.time >= start);
}

function tagSource(read: SwarmRead, label: string): SwarmRead {
  const open = `${read.n} events within ${read.radiusKm} km`;
  const next = `${read.n} events from ${label}, inside ${read.radiusKm} km`;
  if (read.sentence.includes(open)) read.sentence = read.sentence.replace(open, next);
  else if (!read.sentence.startsWith(next)) read.sentence = `${next}. ${read.sentence}`;
  return read;
}

export async function fetchSwarm(opts: {
  lat: number;
  lon: number;
  time: number;
  radiusKm?: number;
  daysBefore?: number;
}): Promise<SwarmRead> {
  const radiusKm = opts.radiusKm ?? 15;
  const daysBefore = opts.daysBefore ?? 7;
  const startMs = opts.time - daysBefore * 86_400_000;
  const endMs = Date.now();

  if (inAleutians(opts.lat, opts.lon)) {
    const events = await fetchAleutianRadius(opts.lat, opts.lon, radiusKm, startMs, endMs);
    const quakes: SwarmQuake[] = events.map((e) => ({
      id: e.id,
      lat: e.lat,
      lon: e.lon,
      depthKm: e.depthKm,
      mag: e.mag,
      time: e.time,
      place: e.place,
      x: 0,
      y: 0,
      along: 0,
    }));
    const read = tagSource(
      readSwarm(keepSequence(quakes, opts.time), radiusKm, false),
      "the Alaska Earthquake Center",
    );
    read.authority = "ak";
    return read;
  }

  const inWeek = Date.now() - opts.time < WEEK_MS;
  if (inWeek) {
    const res = await fetch(WEEK_FEED, { cache: "no-cache" });
    if (!res.ok) throw new Error(`USGS week feed ${res.status}`);
    const data = (await res.json()) as { features?: RawFeature[]; metadata?: { count?: number } };
    const features = data.features ?? [];
    const quakes = keepSequence(toQuakes(features, opts.lat, opts.lon, radiusKm), opts.time);
    const read = tagSource(readSwarm(quakes, radiusKm, false), "the USGS week feed");
    read.authority = "usgs";
    return read;
  }

  const start = new Date(startMs).toISOString().slice(0, 19);
  const end = new Date(endMs).toISOString().slice(0, 19);
  const url = new URL("https://earthquake.usgs.gov/fdsnws/event/1/query");
  url.searchParams.set("format", "geojson");
  url.searchParams.set("latitude", String(opts.lat));
  url.searchParams.set("longitude", String(opts.lon));
  url.searchParams.set("maxradiuskm", String(radiusKm));
  url.searchParams.set("starttime", start);
  url.searchParams.set("endtime", end);
  url.searchParams.set("orderby", "time");
  url.searchParams.set("limit", "2000");
  const res = await fetch(url.toString(), { cache: "no-cache" });
  if (!res.ok) throw new Error(`USGS catalog ${res.status}`);
  const data = (await res.json()) as { features?: RawFeature[] };
  const features = data.features ?? [];
  const read = readSwarm(
    keepSequence(toQuakes(features, opts.lat, opts.lon, radiusKm), opts.time),
    radiusKm,
    features.length >= 2000,
  );
  read.authority = "usgs";
  return read;
}
