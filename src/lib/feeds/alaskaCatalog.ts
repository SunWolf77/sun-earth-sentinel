/**
 * Alaska Earthquake Center origins for the Aleutians.
 * ComCat catalog=ak is the reviewed regional solution (location and depth).
 * The USGS preferred origin out here is often the teleseismic fix.
 * Waveforms are EarthScope BHZ, so the station search uses this origin.
 */

const QUERY = "https://earthquake.usgs.gov/fdsnws/event/1/query";

export type AkEvent = {
  id: string;
  lat: number;
  lon: number;
  depthKm: number;
  mag: number | null;
  time: number;
  place: string;
};

type RawFeature = {
  id?: string;
  geometry?: { coordinates?: number[] };
  properties?: { mag?: number | null; time?: number | null; place?: string | null };
};

/** Island arc, both sides of the dateline. Not mainland Alaska. */
export function inAleutians(lat: number, lon: number): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
  if (lat < 49 || lat > 56) return false;
  return lon >= 165 || lon <= -165;
}

function iso(ms: number): string {
  return new Date(ms).toISOString().slice(0, 19);
}

function toEvents(features: RawFeature[]): AkEvent[] {
  const out: AkEvent[] = [];
  for (const f of features) {
    const c = f.geometry?.coordinates;
    const time = f.properties?.time ?? null;
    if (!c || c.length < 2 || time == null) continue;
    const [lon, lat, depth] = c;
    if (lat == null || lon == null || !inAleutians(lat, lon)) continue;
    out.push({
      id: String(f.id ?? `${lat},${lon},${time}`),
      lat,
      lon,
      depthKm: Number.isFinite(depth) ? depth! : 0,
      mag: f.properties?.mag ?? null,
      time,
      place: f.properties?.place || "",
    });
  }
  return out;
}

async function getFeatures(params: Record<string, string>): Promise<RawFeature[]> {
  const url = new URL(QUERY);
  url.searchParams.set("format", "geojson");
  url.searchParams.set("catalog", "ak");
  url.searchParams.set("orderby", "time");
  url.searchParams.set("limit", "2000");
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url.toString(), { cache: "no-cache" });
  if (!res.ok) throw new Error(`Alaska catalog ${res.status}`);
  const data = (await res.json()) as { features?: RawFeature[] };
  return data.features ?? [];
}

/** Reviewed Aleutian events. Two boxes, one per side of the dateline. Default is 8 days. */
export async function fetchAleutianWeek(days = 8): Promise<AkEvent[]> {
  const start = iso(Date.now() - days * 86_400_000);
  const end = iso(Date.now());
  const boxes = [
    { minlatitude: "49", maxlatitude: "56", minlongitude: "165", maxlongitude: "180" },
    { minlatitude: "49", maxlatitude: "56", minlongitude: "-180", maxlongitude: "-165" },
  ];
  const seen = new Set<string>();
  const out: AkEvent[] = [];
  for (const box of boxes) {
    const features = await getFeatures({ ...box, starttime: start, endtime: end });
    for (const ev of toEvents(features)) {
      if (seen.has(ev.id)) continue;
      seen.add(ev.id);
      out.push(ev);
    }
  }
  return out;
}

/** Reviewed events inside a circle. Used for one swarm. */
export async function fetchAleutianRadius(
  lat: number,
  lon: number,
  radiusKm: number,
  startMs: number,
  endMs: number,
): Promise<AkEvent[]> {
  const features = await getFeatures({
    latitude: String(lat),
    longitude: String(lon),
    maxradiuskm: String(radiusKm),
    starttime: iso(startMs),
    endtime: iso(endMs),
  });
  return toEvents(features);
}

/**
 * The Alaska origin for one shock. Matches on time, inside 120 km.
 * Returns null when this is not the Aleutians or the catalog has no twin.
 */
export async function alaskaOriginNear(opts: {
  lat: number;
  lon: number;
  time: number;
  mag: number | null;
}): Promise<AkEvent | null> {
  if (!inAleutians(opts.lat, opts.lon)) return null;
  const events = await fetchAleutianRadius(
    opts.lat,
    opts.lon,
    120,
    opts.time - 10 * 60_000,
    opts.time + 10 * 60_000,
  );
  if (!events.length) return null;
  let best = events[0]!;
  let bestDt = Math.abs(best.time - opts.time);
  for (const ev of events) {
    const dt = Math.abs(ev.time - opts.time);
    const magOk =
      opts.mag == null || ev.mag == null || Math.abs(ev.mag - opts.mag) <= 0.4;
    const bestOk =
      opts.mag == null || best.mag == null || Math.abs(best.mag - opts.mag) <= 0.4;
    if (magOk && (!bestOk || dt < bestDt)) {
      best = ev;
      bestDt = dt;
    }
  }
  if (bestDt > 3 * 60_000) return null;
  return best;
}
