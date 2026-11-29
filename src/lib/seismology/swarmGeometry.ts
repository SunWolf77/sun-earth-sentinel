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
  points: SwarmQuake[];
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
    (capped ? " The query stopped at 500 events." : "");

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
    points,
  };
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
  const start = new Date(opts.time - daysBefore * 86_400_000).toISOString().slice(0, 19);
  const end = new Date().toISOString().slice(0, 19);
  const url = new URL("https://earthquake.usgs.gov/fdsnws/event/1/query");
  url.searchParams.set("format", "geojson");
  url.searchParams.set("latitude", String(opts.lat));
  url.searchParams.set("longitude", String(opts.lon));
  url.searchParams.set("maxradiuskm", String(radiusKm));
  url.searchParams.set("starttime", start);
  url.searchParams.set("endtime", end);
  url.searchParams.set("orderby", "time");
  url.searchParams.set("limit", "500");
  const res = await fetch(url.toString(), { cache: "no-cache" });
  if (!res.ok) throw new Error(`USGS catalog ${res.status}`);
  const data = (await res.json()) as { features?: RawFeature[] };
  const features = data.features ?? [];
  const quakes: SwarmQuake[] = [];
  for (const f of features) {
    const c = f.geometry?.coordinates;
    if (!c || c.length < 2) continue;
    const [lon, lat, depth] = c;
    const time = f.properties?.time ?? null;
    if (lat == null || lon == null || time == null) continue;
    quakes.push({
      id: String(f.id ?? `${lat},${lon},${time}`),
      lat,
      lon,
      depthKm: Number.isFinite(depth) ? depth! : 0,
      mag: f.properties?.mag ?? null,
      time,
      place: f.properties?.place || "",
      x: 0,
      y: 0,
      along: 0,
    });
  }
  return readSwarm(quakes, radiusKm, features.length >= 500);
}
