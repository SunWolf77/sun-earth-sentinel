import { mergeEqCollections, type EqCollection, type EqFeature } from "@/lib/feeds/usgs";

/** Offshore Manhattan Beach sequence. The week summary feed keeps only a slice of it. */
const MIN_LAT = 33.6;
const MAX_LAT = 34.15;
const MIN_LON = -118.95;
const MAX_LON = -118.15;

export const SOCAL_SPAN_MS = 16 * 86_400_000;

export function inSocalSwarm(lat: number, lon: number): boolean {
  return lat >= MIN_LAT && lat <= MAX_LAT && lon >= MIN_LON && lon <= MAX_LON;
}

export function socalSwarmEvents(features: EqFeature[] | undefined, now = Date.now()): EqFeature[] {
  if (!features?.length) return [];
  const cutoff = now - SOCAL_SPAN_MS;
  return features.filter((f) => {
    const [lon, lat] = f.geometry.coordinates;
    if (lat == null || lon == null || !inSocalSwarm(lat, lon)) return false;
    const t = f.properties.time;
    if (t == null || t < cutoff || t > now + 120_000) return false;
    const mag = f.properties.mag;
    return mag == null || mag >= 1;
  });
}

/** Full catalog for the box, not the capped week summary. */
export async function fetchSocalSwarm(): Promise<EqCollection> {
  const start = new Date(Date.now() - SOCAL_SPAN_MS).toISOString().slice(0, 19);
  const url = new URL("https://earthquake.usgs.gov/fdsnws/event/1/query");
  url.searchParams.set("format", "geojson");
  url.searchParams.set("minlatitude", String(MIN_LAT));
  url.searchParams.set("maxlatitude", String(MAX_LAT));
  url.searchParams.set("minlongitude", String(MIN_LON));
  url.searchParams.set("maxlongitude", String(MAX_LON));
  url.searchParams.set("starttime", start);
  url.searchParams.set("minmagnitude", "1");
  url.searchParams.set("orderby", "time");
  url.searchParams.set("limit", "2000");
  const res = await fetch(url.toString(), { cache: "no-store" });
  if (!res.ok) throw new Error(`USGS SoCal catalog ${res.status}`);
  const data = (await res.json()) as EqCollection;
  for (const f of data.features ?? []) {
    f.properties = { ...f.properties, socalSwarm: true };
  }
  return data;
}

/** Put the sequence back after the week clip and the marker cap. */
export function restoreSocalSwarm(
  col: EqCollection | null,
  swarm: EqCollection | null,
): EqCollection | null {
  if (!swarm?.features?.length) return col;
  const fresh = socalSwarmEvents(swarm.features);
  if (!fresh.length) return col;
  const extra: EqCollection = { type: "FeatureCollection", features: fresh };
  if (!col) return extra;
  return mergeEqCollections(col, extra);
}

/** Map draw: this sequence stays visible under the global magnitude floor. */
export function withSocalOnMap(visible: EqFeature[], catalog: EqFeature[] | undefined): EqFeature[] {
  const extra = socalSwarmEvents(catalog);
  if (!extra.length) return visible;
  const seen = new Set(visible.map((f) => String(f.id ?? "")));
  const add = extra.filter((f) => !seen.has(String(f.id ?? "")));
  return add.length ? [...visible, ...add] : visible;
}
