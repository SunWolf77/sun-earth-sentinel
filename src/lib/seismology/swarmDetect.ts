import { fetchAleutianWeek, inAleutians } from "@/lib/feeds/alaskaCatalog";
import { fetchSocalSwarm } from "@/lib/feeds/socalSwarm";

/**
 * A patch is many small events in one place.
 * The ledger only records what a patch did after we had already seen it.
 * That count is not a forecast.
 */

const FEED = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_month.geojson";
const KEY = "ses_swarm_patches_v1";
const MAX = 40;

export type DetectedPatch = {
  id: string;
  lat: number;
  lon: number;
  place: string;
  n: number;
  magMax: number | null;
  time: number;
  depth: number;
  /** Largest event, so a click can select that quake rather than the centroid. */
  eventLat: number;
  eventLon: number;
  radiusKm: number;
  /** Newest event in the run. The list keeps the swarm until this is a week old. */
  lastTime: number;
};

export type PatchRecord = DetectedPatch & {
  firstSeen: number;
  firstN: number;
  firstMax: number | null;
  /** Set once the patch is at least a day old. */
  grew: boolean | null;
};

type Raw = {
  id?: string;
  geometry?: { coordinates?: number[] };
  properties?: { mag?: number | null; time?: number | null; place?: string | null };
};

function km(lat1: number, lon1: number, lat2: number, lon2: number): number {
  let dlon = lon2 - lon1;
  if (dlon > 180) dlon -= 360;
  if (dlon < -180) dlon += 360;
  const x = dlon * 111.195 * Math.cos((((lat1 + lat2) / 2) * Math.PI) / 180);
  const y = (lat2 - lat1) * 111.195;
  return Math.hypot(x, y);
}

type Ev = { id: string; lat: number; lon: number; depth: number; mag: number | null; time: number; place: string };

function gridEvents(events: Ev[], cellDeg = 0.5): Map<string, Ev[]> {
  const cells = new Map<string, Ev[]>();
  for (const ev of events) {
    const key = `${Math.floor(ev.lat / cellDeg)},${Math.floor(ev.lon / cellDeg)}`;
    const arr = cells.get(key);
    if (arr) arr.push(ev);
    else cells.set(key, [ev]);
  }
  return cells;
}

function nearEvents(cells: Map<string, Ev[]>, lat: number, lon: number, radiusKm: number, cellDeg = 0.5): Ev[] {
  const dlat = radiusKm / 111;
  const dlon = radiusKm / (111 * Math.cos((lat * Math.PI) / 180) || 1);
  const i0 = Math.floor((lat - dlat) / cellDeg);
  const i1 = Math.floor((lat + dlat) / cellDeg);
  const j0 = Math.floor((lon - dlon) / cellDeg);
  const j1 = Math.floor((lon + dlon) / cellDeg);
  const out: Ev[] = [];
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      const arr = cells.get(`${i},${j}`);
      if (arr) out.push(...arr);
    }
  }
  return out;
}

/** Same run: walk across quiet gaps of up to 3 days. A longer gap is a different swarm. */
function heldNear(events: Ev[], seed: Ev, gapMs = 3 * 86_400_000): Ev[] {
  const ids = new Set<string>([seed.id]);
  let minT = seed.time;
  let maxT = seed.time;
  let changed = true;
  while (changed) {
    changed = false;
    for (const ev of events) {
      if (ids.has(ev.id)) continue;
      if (ev.time < minT - gapMs || ev.time > maxT + gapMs) continue;
      ids.add(ev.id);
      if (ev.time < minT) minT = ev.time;
      if (ev.time > maxT) maxT = ev.time;
      changed = true;
    }
  }
  return events.filter((ev) => ids.has(ev.id));
}

export function detectPatches(
  events: Ev[],
  radiusKm = 15,
  minCount = 8,
): DetectedPatch[] {
  const cells = gridEvents(events);
  const ranked = events
    .map((ev) => ({
      ev,
      neigh: nearEvents(cells, ev.lat, ev.lon, radiusKm).filter(
        (o) => km(ev.lat, ev.lon, o.lat, o.lon) <= radiusKm,
      ),
    }))
    .filter((c) => c.neigh.length >= minCount)
    .sort((a, b) => b.neigh.length - a.neigh.length);
  const patches: DetectedPatch[] = [];
  for (const c of ranked) {
    let lat = 0;
    let lon = 0;
    let magMax = -Infinity;
    let when = 0;
    let place = c.ev.place;
    let depth = c.ev.depth;
    let id = c.ev.id;
    let eventLat = c.ev.lat;
    let eventLon = c.ev.lon;
    let lastTime = c.ev.time;
    for (const p of c.neigh) {
      lat += p.lat;
      lon += p.lon;
      if (p.time > lastTime) lastTime = p.time;
      if (p.mag != null && p.mag > magMax) {
        magMax = p.mag;
        when = p.time;
        place = p.place || place;
        depth = p.depth;
        id = p.id;
        eventLat = p.lat;
        eventLon = p.lon;
      }
      if (p.time > when && magMax === -Infinity) when = p.time;
    }
    lat /= c.neigh.length;
    lon /= c.neigh.length;
    if (patches.some((p) => km(p.lat, p.lon, lat, lon) < radiusKm)) continue;
    patches.push({
      id,
      lat,
      lon,
      place: place || "Patch",
      n: c.neigh.length,
      magMax: Number.isFinite(magMax) ? magMax : null,
      time: when || c.ev.time,
      depth,
      eventLat,
      eventLon,
      radiusKm,
      lastTime,
    });
    if (patches.length >= 8) break;
  }
  return patches;
}

/** A mainshock and its aftershocks, spread wider than a tight micro-patch. */
export function detectSequences(
  events: { id: string; lat: number; lon: number; depth: number; mag: number | null; time: number; place: string }[],
  radiusKm = 80,
  minMag = 4,
  minSeed = 5.5,
  minCount = 3,
): DetectedPatch[] {
  const usable = events.filter((e) => e.mag != null && e.mag >= minMag);
  const seeds = usable
    .filter((e) => (e.mag ?? 0) >= minSeed)
    .sort((a, b) => (b.mag ?? 0) - (a.mag ?? 0));
  const patches: DetectedPatch[] = [];
  for (const seed of seeds) {
    const neigh = usable.filter(
      (o) =>
        km(seed.lat, seed.lon, o.lat, o.lon) <= radiusKm &&
        o.time >= seed.time - 48 * 3_600_000,
    );
    if (neigh.length < minCount) continue;
    let lat = 0;
    let lon = 0;
    for (const p of neigh) {
      lat += p.lat;
      lon += p.lon;
    }
    lat /= neigh.length;
    lon /= neigh.length;
    if (patches.some((p) => km(p.lat, p.lon, lat, lon) < radiusKm)) continue;
    patches.push({
      id: seed.id,
      lat,
      lon,
      place: seed.place || "Sequence",
      n: neigh.length,
      magMax: seed.mag,
      time: seed.time,
      depth: seed.depth,
      eventLat: seed.lat,
      eventLon: seed.lon,
      radiusKm,
      lastTime: neigh.reduce((max, p) => Math.max(max, p.time), seed.time),
    });
    if (patches.length >= 8) break;
  }
  return patches;
}

export function loadPatchLedger(): PatchRecord[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const j = JSON.parse(raw) as PatchRecord[];
    return Array.isArray(j) ? j : [];
  } catch {
    return [];
  }
}

/** Update the ledger. A patch can be marked only after a day, from the new count. */
export function recordPatches(found: DetectedPatch[], now = Date.now()): PatchRecord[] {
  const prev = loadPatchLedger();
  const byId = new Map(prev.map((p) => [patchKey(p.lat, p.lon), p]));
  for (const f of found) {
    const key = patchKey(f.lat, f.lon);
    const old = byId.get(key);
    if (!old) {
      byId.set(key, {
        ...f,
        firstSeen: now,
        firstN: f.n,
        firstMax: f.magMax,
        grew: null,
      });
      continue;
    }
    const grew =
      old.grew ??
      (now - old.firstSeen >= 86_400_000
        ? f.n >= old.firstN + 8 || (f.magMax ?? 0) >= (old.firstMax ?? 0) + 0.5
        : null);
    byId.set(key, {
      ...old,
      ...f,
      firstSeen: old.firstSeen,
      firstN: old.firstN,
      firstMax: old.firstMax,
      grew,
    });
  }
  const next = [...byId.values()].sort((a, b) => b.firstSeen - a.firstSeen).slice(0, MAX);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* quota */
  }
  return next;
}

export function tallyLine(rows: PatchRecord[]): string {
  const checked = rows.filter((r) => r.grew != null);
  if (!checked.length) return "";
  const grew = checked.filter((r) => r.grew).length;
  return `${grew} of ${checked.length} patches we had already seen were larger a day later. That is a count of the past, not a forecast.`;
}

function patchKey(lat: number, lon: number): string {
  return `${lat.toFixed(1)},${lon.toFixed(1)}`;
}

function sequenceRadius(mag: number | null): number {
  if (mag == null) return 15;
  if (mag >= 7) return 200;
  if (mag >= 6) return 120;
  if (mag >= 5) return 40;
  return 15;
}

/** Largest shock owns the connected run, including events from before it, until the swarm goes quiet. */
function claimSequences(events: Ev[]): DetectedPatch[] {
  const cells = gridEvents(events);
  const seeds = events
    .filter((e) => (e.mag ?? 0) >= 5)
    .sort((a, b) => (b.mag ?? 0) - (a.mag ?? 0) || b.time - a.time);
  const claimed = new Set<string>();
  const patches: DetectedPatch[] = [];
  for (const seed of seeds) {
    if (claimed.has(seed.id)) continue;
    const radiusKm = sequenceRadius(seed.mag);
    const spatial = nearEvents(cells, seed.lat, seed.lon, radiusKm).filter(
      (o) => km(seed.lat, seed.lon, o.lat, o.lon) <= radiusKm,
    );
    const neigh = heldNear(spatial, seed);
    if (neigh.length < 3) continue;
    for (const o of neigh) claimed.add(o.id);
    let lat = 0;
    let lon = 0;
    let lastTime = seed.time;
    for (const p of neigh) {
      lat += p.lat;
      lon += p.lon;
      if (p.time > lastTime) lastTime = p.time;
    }
    lat /= neigh.length;
    lon /= neigh.length;
    patches.push({
      id: seed.id,
      lat,
      lon,
      place: seed.place || "Sequence",
      n: neigh.length,
      magMax: seed.mag,
      time: seed.time,
      depth: seed.depth,
      eventLat: seed.lat,
      eventLon: seed.lon,
      radiusKm,
      lastTime,
    });
    if (patches.length >= 8) break;
  }
  const recentCut = Date.now() - 14 * 86_400_000;
  const leftover = events.filter((e) => !claimed.has(e.id) && e.time >= recentCut);
  for (const tight of detectPatches(leftover)) {
    if (patches.some((p) => km(p.lat, p.lon, tight.lat, tight.lon) < p.radiusKm)) continue;
    const spatial = nearEvents(cells, tight.eventLat, tight.eventLon, tight.radiusKm).filter(
      (o) => km(tight.eventLat, tight.eventLon, o.lat, o.lon) <= tight.radiusKm,
    );
    const seed = spatial.find((o) => o.id === tight.id) ?? spatial[0];
    const held = seed ? heldNear(spatial, seed) : [];
    const lastTime = held.reduce((max, p) => Math.max(max, p.time), tight.lastTime);
    patches.push(held.length >= tight.n ? { ...tight, n: held.length, lastTime } : { ...tight, lastTime });
    if (patches.length >= 8) break;
  }
  return patches;
}

export async function fetchDayPatches(): Promise<DetectedPatch[]> {
  const res = await fetch(`${FEED}?_=${Date.now()}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`USGS month catalog ${res.status}`);
  const data = (await res.json()) as { features?: Raw[] };
  const events = [];
  for (const f of data.features ?? []) {
    const c = f.geometry?.coordinates;
    const time = f.properties?.time ?? null;
    if (!c || c.length < 2 || time == null) continue;
    const [lon, lat, depth] = c;
    if (lat == null || lon == null) continue;
    events.push({
      id: String(f.id ?? `${lat},${lon},${time}`),
      lat,
      lon,
      depth: Number.isFinite(depth) ? depth! : 0,
      mag: f.properties?.mag ?? null,
      time,
      place: f.properties?.place || "",
    });
  }
  const ak = await fetchAleutianWeek(30).catch(() => []);
  const socal = await fetchSocalSwarm().catch(() => null);
  const kept = ak.length
    ? events.filter((e) => !inAleutians(e.lat, e.lon))
    : events;
  if (ak.length) {
    for (const e of ak) {
      kept.push({
        id: e.id,
        lat: e.lat,
        lon: e.lon,
        depth: e.depthKm,
        mag: e.mag,
        time: e.time,
        place: e.place,
      });
    }
  }
  const seen = new Set(kept.map((e) => e.id));
  for (const f of socal?.features ?? []) {
    const c = f.geometry?.coordinates;
    const time = f.properties?.time ?? null;
    if (!c || c.length < 2 || time == null) continue;
    const id = String(f.id ?? `${c[1]},${c[0]},${time}`);
    if (seen.has(id)) continue;
    seen.add(id);
    kept.push({
      id,
      lat: c[1]!,
      lon: c[0]!,
      depth: Number.isFinite(c[2]) ? c[2]! : 0,
      mag: f.properties?.mag ?? null,
      time,
      place: f.properties?.place || "",
    });
  }
  return keepActive(claimSequences(kept));
}

const QUIET_MS = 7 * 86_400_000;

/** Still listed while any event in the patch is newer than a week. A week of nothing drops it. */
function keepActive(found: DetectedPatch[], now = Date.now()): DetectedPatch[] {
  const live = found.filter((p) => p.lastTime >= now - QUIET_MS);
  const seen = new Set(live.map((p) => patchKey(p.lat, p.lon)));
  for (const old of loadPatchLedger()) {
    const key = patchKey(old.lat, old.lon);
    if (seen.has(key)) continue;
    const last = old.lastTime ?? old.time;
    if (now - last >= QUIET_MS) continue;
    if (now - old.firstSeen > 120 * 86_400_000) continue;
    seen.add(key);
    live.push(old);
  }
  return live.slice(0, 8);
}
