import { fetchSocalSwarm, inSocalSwarm } from "@/lib/feeds/socalSwarm";
import type { EqFeature } from "@/lib/feeds/usgs";

/** A temporary map pin. It is the sequence, not one of the dots the magnitude floor keeps. */
export type SwarmPin = {
  id: string;
  lat: number;
  lon: number;
  place: string;
  n: number;
  magMax: number | null;
  time: number;
  depth: number;
  eventLat: number;
  eventLon: number;
  radiusKm: number;
  quakes: { lat: number; lon: number; mag: number | null }[];
};

type Ev = {
  id: string;
  lat: number;
  lon: number;
  depth: number;
  mag: number | null;
  time: number;
  place: string;
};

function km(lat1: number, lon1: number, lat2: number, lon2: number): number {
  let dlon = lon2 - lon1;
  if (dlon > 180) dlon -= 360;
  if (dlon < -180) dlon += 360;
  const x = dlon * 111.195 * Math.cos((((lat1 + lat2) / 2) * Math.PI) / 180);
  const y = (lat2 - lat1) * 111.195;
  return Math.hypot(x, y);
}

function asEvents(features: EqFeature[] | undefined): Ev[] {
  const out: Ev[] = [];
  for (const f of features ?? []) {
    const [lon, lat, depth] = f.geometry.coordinates;
    const time = f.properties.time;
    if (lat == null || lon == null || time == null) continue;
    out.push({
      id: String(f.id ?? `${lat},${lon},${time}`),
      lat,
      lon,
      depth: typeof depth === "number" && Number.isFinite(depth) ? depth : 0,
      mag: f.properties.mag ?? null,
      time,
      place: f.properties.place || "",
    });
  }
  return out;
}

function toQuakes(events: Ev[]): SwarmPin["quakes"] {
  return events.slice(0, 800).map((e) => ({ lat: e.lat, lon: e.lon, mag: e.mag }));
}

/** M5+ sequences already in the loaded catalog. The count is that catalog, not the full box. */
export function catalogSwarmPins(features: EqFeature[] | undefined): SwarmPin[] {
  const events = asEvents(features);
  const seeds = events
    .filter((e) => (e.mag ?? 0) >= 5)
    .sort((a, b) => (b.mag ?? 0) - (a.mag ?? 0) || b.time - a.time);
  const claimed = new Set<string>();
  const pins: SwarmPin[] = [];
  for (const seed of seeds) {
    if (claimed.has(seed.id)) continue;
    const radiusKm = seed.mag != null && seed.mag >= 6 ? 80 : 40;
    const start = seed.time - 48 * 3_600_000;
    const neigh = events.filter(
      (o) => o.time >= start && km(seed.lat, seed.lon, o.lat, o.lon) <= radiusKm,
    );
    if (neigh.length < 4) continue;
    for (const o of neigh) claimed.add(o.id);
    pins.push({
      id: seed.id,
      lat: seed.lat,
      lon: seed.lon,
      place: seed.place || "Sequence",
      n: neigh.length,
      magMax: seed.mag,
      time: seed.time,
      depth: seed.depth,
      eventLat: seed.lat,
      eventLon: seed.lon,
      radiusKm,
      quakes: toQuakes(neigh),
    });
    if (pins.length >= 6) break;
  }
  return pins;
}

function pinFromFeatures(features: EqFeature[], radiusKm: number): SwarmPin | null {
  const events = asEvents(features);
  if (events.length < 8) return null;
  const seed = [...events].sort((a, b) => (b.mag ?? 0) - (a.mag ?? 0) || b.time - a.time)[0]!;
  return {
    id: seed.id,
    lat: seed.lat,
    lon: seed.lon,
    place: seed.place || "Sequence",
    n: events.length,
    magMax: seed.mag,
    time: seed.time,
    depth: seed.depth,
    eventLat: seed.lat,
    eventLon: seed.lon,
    radiusKm,
    quakes: toQuakes(events),
  };
}

let socalCache: { at: number; pin: SwarmPin | null } | null = null;

export async function loadSwarmPins(features: EqFeature[] | undefined): Promise<SwarmPin[]> {
  const now = Date.now();
  if (!socalCache || now - socalCache.at > 180_000) {
    let pin: SwarmPin | null = null;
    try {
      const col = await fetchSocalSwarm();
      pin = pinFromFeatures(col.features ?? [], 15);
    } catch {
      pin = null;
    }
    socalCache = { at: now, pin };
  }
  const out: SwarmPin[] = [];
  const socal = socalCache.pin;
  if (socal) out.push(socal);
  for (const p of catalogSwarmPins(features)) {
    if (socal && (inSocalSwarm(p.lat, p.lon) || km(socal.lat, socal.lon, p.lat, p.lon) < 50)) continue;
    if (out.some((o) => km(o.lat, o.lon, p.lat, p.lon) < 40)) continue;
    out.push(p);
  }
  return out.slice(0, 6);
}
