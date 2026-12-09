import { haversineKm } from "@/lib/seismology/sameEvent";
import { fetchAleutianRadius, inAleutians } from "@/lib/feeds/alaskaCatalog";
import { inSocalSwarm } from "@/lib/feeds/socalSwarm";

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
  /** Whether the count is falling, holding, or rising, and a next-day range if that pace holds. */
  rate: RateRead;
  /** First event of the connected run. Not the day the window was opened. */
  onset: number | null;
  /** Newest event still in the run. */
  latest: number | null;
  points: SwarmQuake[];
  /** ak = Alaska Earthquake Center reviewed origins. */
  authority?: "ak" | "usgs";
};

/** fading = the count is dropping. building = the latest window is busier. steady = same pace. soon = not enough time. */
export type RateCall = "fading" | "steady" | "building" | "soon";

export type RateDay = { label: string; n: number };

export type RateRead = {
  call: RateCall;
  headline: string;
  detail: string;
  /** Magnitude where the catalog is fullest, already formatted. */
  floor: string;
  days: RateDay[];
};

const LIMIT =
  "That range is a count of earthquakes if this same pace continues. Earthquakes are the symptom. This does not say how the plates are moving, and it does not say whether a larger shock will happen.";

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

const DAY = 86_400_000;

function soonRate(why: string, days: RateDay[] = []): RateRead {
  return {
    call: "soon",
    headline: "Too soon to say if this is building or fading.",
    detail: `${why} ${LIMIT}`,
    floor: "",
    days,
  };
}

/** Magnitude where the catalog is fullest: the busiest 0.2 bin, lowered until 15 events remain. */
function floorMag(mags: number[]): number {
  if (!mags.length) return 0;
  const sorted = [...mags].sort((a, b) => a - b);
  if (mags.length < 20) return sorted[Math.floor(sorted.length * 0.1)]!;
  const bins = new Map<number, number>();
  for (const m of mags) {
    const b = Math.round(m * 5) / 5;
    bins.set(b, (bins.get(b) ?? 0) + 1);
  }
  let best = sorted[0]!;
  let n = -1;
  for (const [b, c] of bins) {
    if (c > n || (c === n && b < best)) {
      n = c;
      best = b;
    }
  }
  let mc = best;
  while (mags.filter((m) => m >= mc - 1e-6).length < 15 && mc > sorted[0]!) {
    mc = Math.round((mc - 0.2) * 5) / 5;
  }
  return mc;
}

function dayStrip(used: { time: number }[]): RateDay[] {
  if (used.length < 2) return [];
  const t0 = used[0]!.time;
  const t1 = used[used.length - 1]!.time;
  const bins: RateDay[] = [];
  if (t1 - t0 < 36 * 3_600_000) {
    const step = 6 * 3_600_000;
    for (let t = t0; t <= t1 && bins.length < 12; t += step) {
      const n = used.filter((p) => p.time >= t && p.time < t + step).length;
      bins.push({ label: `${String(new Date(t).getUTCHours()).padStart(2, "0")}Z`, n });
    }
    return bins;
  }
  const start = Date.UTC(new Date(t0).getUTCFullYear(), new Date(t0).getUTCMonth(), new Date(t0).getUTCDate());
  for (let t = start; t <= t1; t += DAY) {
    const n = used.filter((p) => p.time >= t && p.time < t + DAY).length;
    bins.push({ label: new Date(t).toISOString().slice(5, 10), n });
  }
  return bins.slice(-16);
}

/** ∫ (t+c)^(−p) dt, with t in days. */
function omoriInt(t0: number, t1: number, c: number, p: number): number {
  if (!(t1 > t0) || !(c > 0)) return 0;
  if (Math.abs(p - 1) < 1e-3) return Math.log((t1 + c) / (t0 + c));
  const a = 1 - p;
  return ((t1 + c) ** a - (t0 + c) ** a) / a;
}

function band(expected: number): [number, number] {
  const low = Math.max(0, Math.round(expected * 0.5));
  const high = Math.max(low, Math.round(expected * 2));
  return [low, high];
}

function bathLine(main: number, second: number): string {
  const dM = main - second;
  if (dM >= 1.6) {
    return ` The next largest is M${second.toFixed(1)}, ${dM.toFixed(1)} below the M${main.toFixed(1)}. That gap is wider than the usual aftershock gap of about 1.2. It describes this catalog. It is not a ceiling.`;
  }
  if (dM >= 0.9) {
    return ` The next largest is M${second.toFixed(1)}, ${dM.toFixed(1)} below the M${main.toFixed(1)}. That is near the usual aftershock gap of about 1.2. It describes this catalog. It is not a limit on what can still happen.`;
  }
  return ` The next largest is M${second.toFixed(1)}, only ${dM.toFixed(1)} below the M${main.toFixed(1)}. A typical aftershock gap is nearer 1.2. This catalog is tighter than that. It does not mean a larger shock is owed.`;
}

function countBetween(used: SwarmQuake[], a: number, b: number): number {
  let n = 0;
  for (const p of used) if (p.time >= a && p.time < b) n++;
  return n;
}

/**
 * Count above the catalog floor.
 * If the largest shock is early, fit an Omori falloff to the earlier part and
 * score the latest day against it. Otherwise compare the last window with the one before.
 * The next-day range assumes that pace continues. It is not a shock-size forecast.
 */
export function rateOf(points: SwarmQuake[], now = Date.now()): RateRead {
  const stamped = points.filter((p) => Number.isFinite(p.time) && p.mag != null && Number.isFinite(p.mag));
  if (stamped.length < 12) return soonRate("Fewer than 12 events with a magnitude.");
  const mc = floorMag(stamped.map((p) => p.mag!));
  const used = stamped.filter((p) => p.mag! >= mc - 1e-6).sort((a, b) => a.time - b.time);
  const days = dayStrip(used);
  if (used.length < 12) return soonRate("Too few events above the catalog floor.", days);
  const t0 = used[0]!.time;
  const t1 = Math.max(used[used.length - 1]!.time, now);
  if (t1 - t0 < 12 * 3_600_000) return soonRate("The run is shorter than 12 hours.", days);

  const main = used.reduce((a, b) => (b.mag! > a.mag! ? b : a));
  const others = used.filter((p) => p.id !== main.id);
  const secondMag = others.length ? others.reduce((a, b) => (b.mag! > a.mag! ? b : a)).mag! : main.mag!;
  const after = used.filter((p) => p.time > main.time + 60_000);
  const early = main.time <= t0 + (Math.min(now, used[used.length - 1]!.time) - t0) * 0.45;
  const ageDays = (now - main.time) / DAY;
  if (early && after.length >= 12 && ageDays >= 0.75) {
    return omoriRead(used, main, secondMag, mc, days, now);
  }
  return paceRead(used, main.mag!, secondMag, mc, days, now);
}

function omoriRead(
  used: SwarmQuake[],
  main: SwarmQuake,
  secondMag: number,
  mc: number,
  days: RateDay[],
  now: number,
): RateRead {
  const tNow = (now - main.time) / DAY;
  const after = used.filter((p) => p.time > main.time + 60_000);
  const split = tNow > 2 ? tNow - 1 : tNow * 0.7;
  const fit = after.filter((p) => (p.time - main.time) / DAY <= split);
  const hold = after.filter((p) => (p.time - main.time) / DAY > split);
  if (fit.length < 8 || split < 0.3) {
    return soonRate("The largest shock is still too recent to score a falloff.", days);
  }
  const ps = [0.4, 0.6, 0.8, 1, 1.1, 1.2, 1.4, 1.6];
  const cs = [0.02, 0.05, 0.1, 0.25, 0.5, 1];
  let bestP = 1;
  let bestC = 0.1;
  let bestK = fit.length;
  let bestL = -Infinity;
  for (const p of ps) {
    for (const c of cs) {
      const integ = omoriInt(0, split, c, p);
      if (!(integ > 0)) continue;
      const k = fit.length / integ;
      let sum = 0;
      for (const ev of fit) {
        const t = (ev.time - main.time) / DAY;
        sum += Math.log(t + c);
      }
      const logL = fit.length * Math.log(k) - p * sum - fit.length;
      if (logL > bestL) {
        bestL = logL;
        bestP = p;
        bestC = c;
        bestK = k;
      }
    }
  }
  const expHold = bestK * omoriInt(split, tNow, bestC, bestP);
  const obs = hold.length;
  const next = bestK * omoriInt(tNow, tNow + 1, bestC, bestP);
  const [fitLow, fitHigh] = band(next);
  const floor = `M${mc.toFixed(1)}`;
  const holdWord = tNow > 2 ? "24 hours" : "latest part";
  const recentBit =
    holdWord === "24 hours"
      ? `${obs} event${obs === 1 ? "" : "s"} in the last 24 hours`
      : `${obs} event${obs === 1 ? "" : "s"} in the latest part`;
  const bath = bathLine(main.mag!, secondMag);
  const before = used.filter((p) => p.time < main.time - 60_000 && main.time - p.time <= 2 * DAY).length;
  const beforeBit =
    before >= 3 ? ` ${before} events in the two days before the largest are in the box. They are not part of the falloff.` : "";

  let call: RateCall;
  let headline: string;
  let proj: string;
  if (expHold < 1) {
    if (obs >= 4) {
      call = "building";
      headline = `Not fading. ${recentBit} at ${floor} and above. The fitted falloff expected almost none.`;
    } else {
      call = "fading";
      headline = `Fading. ${recentBit} at ${floor} and above.`;
    }
  } else if (obs >= Math.max(4, expHold * 1.7)) {
    call = "building";
    headline = `Not fading. ${recentBit} at ${floor} and above. The falloff fitted to the earlier events expected about ${Math.round(expHold)}.`;
  } else if (obs <= expHold * 0.55) {
    call = "fading";
    headline = `Fading faster than a usual aftershock falloff. ${recentBit} at ${floor} and above. The fit expected about ${Math.max(1, Math.round(expHold))}.`;
  } else {
    call = "fading";
    headline = `Fading the way aftershocks usually do. The falloff index is ${bestP.toFixed(1)} (1 is the usual pace). ${recentBit} at ${floor} and above.`;
  }
  if (call === "building") {
    const lo = Math.round(obs * 0.5);
    const hi = Math.max(lo, Math.round(obs * 1.5));
    proj = `The fitted falloff would put about ${fitLow} to ${fitHigh} events in the next day. The latest pace is higher, so if the last 24 hours repeat, the next day is about ${lo} to ${hi}, and lower if the falloff reasserts. Fitted index ${bestP.toFixed(1)}.`;
  } else if (headline.startsWith("Fading faster")) {
    proj = `If this quieter pace continues, about ${fitLow} to ${fitHigh} events at ${floor} and above in the next day. Fitted index ${bestP.toFixed(1)}.`;
  } else {
    proj = `If that same falloff continues, about ${fitLow} to ${fitHigh} events at ${floor} and above in the next day.`;
  }
  return {
    call,
    headline,
    detail: `${proj}${bath}${beforeBit} ${LIMIT}`,
    floor,
    days,
  };
}

function paceRead(
  used: SwarmQuake[],
  mainMag: number,
  secondMag: number,
  mc: number,
  days: RateDay[],
  now: number,
): RateRead {
  const t0 = used[0]!.time;
  const span = now - t0;
  const window = span >= 2 * DAY ? DAY : Math.max(6 * 3_600_000, span / 3);
  const recent = countBetween(used, now - window, now + 1);
  const prior = countBetween(used, now - 2 * window, now - window);
  const word = window >= DAY * 0.9 ? "day" : `${Math.round(window / 3_600_000)} hours`;
  const floor = `M${mc.toFixed(1)}`;
  const how =
    window >= DAY * 0.9
      ? `The last day has ${recent} events at ${floor} and above. The day before had ${prior}.`
      : `The last ${word} include ${recent} events at ${floor} and above. The ${word} before had ${prior}.`;
  let call: RateCall = "steady";
  if (recent >= prior * 1.5 && recent >= prior + 3) call = "building";
  else if (prior >= recent * 1.5 && prior >= recent + 3) call = "fading";
  else if (recent === 0 && prior === 0) call = "fading";
  const name = call === "building" ? "Building" : call === "fading" ? "Fading" : "Steady";
  let proj: string;
  if (call === "building") {
    const lo = recent;
    const hi = Math.max(lo, Math.round(recent * 1.5));
    proj = `The last ${word} sped up, so copying it forward is the low side: about ${lo} to ${hi} events in the next ${word}. A rise can stop.`;
  } else if (call === "fading") {
    const lo = Math.round(recent * 0.5);
    const hi = Math.max(lo, recent);
    proj = `If the slower ${word} is the new pace, the next ${word} is about ${lo} to ${hi} events.`;
  } else {
    const lo = Math.round(recent * 0.5);
    const hi = Math.max(lo, Math.round(recent * 1.5));
    proj = `If this ${word} repeats, about ${lo} to ${hi} events in the next one.`;
  }
  const owned =
    mainMag - secondMag < 0.6
      ? ` The largest is M${mainMag.toFixed(1)} and the next is ${(mainMag - secondMag).toFixed(1)} below it, so no single shock owns the run.`
      : bathLine(mainMag, secondMag);
  return { call, headline: `${name}. ${how}`, detail: `${proj}${owned} ${LIMIT}`, floor, days };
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
    rate: rateOf(points),
    ...spanOf(points),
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
    rate: rateOf(points),
    ...spanOf(points),
    points,
  };
}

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

function spanOf(points: SwarmQuake[]): { onset: number | null; latest: number | null } {
  let onset: number | null = null;
  let latest: number | null = null;
  for (const p of points) {
    if (onset == null || p.time < onset) onset = p.time;
    if (latest == null || p.time > latest) latest = p.time;
  }
  return { onset, latest };
}

/** A gap longer than this starts a different run. Shorter quiet stretches stay in the same swarm. */
const SWARM_GAP = 3 * DAY;
const SWARM_LOOK = 30 * DAY;
const SWARM_MAX = 90 * DAY;
const ONSET_KEY = "ses_swarm_onset_v1";

type OnsetRec = { lat: number; lon: number; started: number };

function readOnsets(): OnsetRec[] {
  try {
    if (typeof localStorage === "undefined") return [];
    const raw = localStorage.getItem(ONSET_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as OnsetRec[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function onsetNear(lat: number, lon: number): number | null {
  let best: number | null = null;
  for (const rec of readOnsets()) {
    if (haversineKm(lat, lon, rec.lat, rec.lon) > 40) continue;
    if (best == null || rec.started < best) best = rec.started;
  }
  return best;
}

function rememberOnset(lat: number, lon: number, started: number): void {
  try {
    if (typeof localStorage === "undefined") return;
    const next = readOnsets().filter((rec) => haversineKm(lat, lon, rec.lat, rec.lon) > 40);
    next.unshift({ lat, lon, started });
    localStorage.setItem(ONSET_KEY, JSON.stringify(next.slice(0, 20)));
  } catch {
    /* quota */
  }
}

/**
 * The clicked quake does not reset the clock.
 * Walk out from it across gaps of up to 3 days, backward and forward, and keep that whole run.
 */
export function holdSwarm(quakes: SwarmQuake[], clickedTime: number): SwarmQuake[] {
  if (quakes.length < 2) return quakes;
  const sorted = [...quakes].sort((a, b) => a.time - b.time);
  let anchor = sorted[0]!;
  let bestDt = Infinity;
  for (const q of sorted) {
    const dt = Math.abs(q.time - clickedTime);
    if (dt < bestDt) {
      bestDt = dt;
      anchor = q;
    }
  }
  if (bestDt > 6 * 3_600_000) {
    anchor = sorted.reduce((a, b) => ((b.mag ?? -9) > (a.mag ?? -9) ? b : a));
  }
  const ids = new Set<string>([anchor.id]);
  let minT = anchor.time;
  let maxT = anchor.time;
  let changed = true;
  while (changed) {
    changed = false;
    for (const q of sorted) {
      if (ids.has(q.id)) continue;
      if (q.time < minT - SWARM_GAP || q.time > maxT + SWARM_GAP) continue;
      ids.add(q.id);
      if (q.time < minT) minT = q.time;
      if (q.time > maxT) maxT = q.time;
      changed = true;
    }
  }
  const held = sorted.filter((q) => ids.has(q.id));
  return held;
}

function dedupeQuakes(quakes: SwarmQuake[]): SwarmQuake[] {
  const seen = new Set<string>();
  const out: SwarmQuake[] = [];
  for (const q of quakes) {
    if (seen.has(q.id)) continue;
    seen.add(q.id);
    out.push(q);
  }
  return out;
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
  const socal = inSocalSwarm(opts.lat, opts.lon);
  const radiusKm = socal ? Math.max(opts.radiusKm ?? 15, 25) : (opts.radiusKm ?? 15);
  const endMs = Date.now();
  const remembered = onsetNear(opts.lat, opts.lon);
  let from = Math.max(endMs - SWARM_MAX, Math.min(opts.time, endMs) - SWARM_LOOK);
  if (remembered != null) from = Math.max(endMs - SWARM_MAX, Math.min(from, remembered - DAY));

  const load = async (startMs: number, stopMs: number): Promise<{ quakes: SwarmQuake[]; capped: boolean }> => {
    if (inAleutians(opts.lat, opts.lon)) {
      const events = await fetchAleutianRadius(opts.lat, opts.lon, radiusKm, startMs, stopMs);
      return {
        capped: events.length >= 2000,
        quakes: events.map((e) => ({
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
        })),
      };
    }
    const url = new URL("https://earthquake.usgs.gov/fdsnws/event/1/query");
    url.searchParams.set("format", "geojson");
    url.searchParams.set("latitude", String(opts.lat));
    url.searchParams.set("longitude", String(opts.lon));
    url.searchParams.set("maxradiuskm", String(radiusKm));
    url.searchParams.set("starttime", new Date(startMs).toISOString().slice(0, 19));
    url.searchParams.set("endtime", new Date(stopMs).toISOString().slice(0, 19));
    url.searchParams.set("orderby", "time");
    url.searchParams.set("limit", "2000");
    const res = await fetch(url.toString(), { cache: "no-store" });
    if (!res.ok) throw new Error(`USGS catalog ${res.status}`);
    const data = (await res.json()) as { features?: RawFeature[] };
    const features = data.features ?? [];
    return { quakes: toQuakes(features, opts.lat, opts.lon, radiusKm), capped: features.length >= 2000 };
  };

  let capped = false;
  let loaded = await load(from, endMs);
  capped = loaded.capped;
  let quakes = loaded.quakes;
  for (let extra = 0; extra < 2; extra++) {
    const held = holdSwarm(quakes, opts.time);
    const earliest = held.reduce((min, q) => Math.min(min, q.time), Infinity);
    const touchesEdge = held.length > 0 && earliest < from + 36 * 3_600_000;
    const canExtend = from > endMs - SWARM_MAX + DAY;
    if (!touchesEdge || !canExtend) {
      quakes = held;
      break;
    }
    const nextFrom = Math.max(endMs - SWARM_MAX, from - SWARM_LOOK);
    const older = await load(nextFrom, from);
    capped = capped || older.capped;
    from = nextFrom;
    quakes = dedupeQuakes([...older.quakes, ...quakes]);
    if (extra === 1) quakes = holdSwarm(quakes, opts.time);
  }

  const span = spanOf(quakes);
  if (span.onset != null && quakes.length >= 8) {
    const seed = quakes.reduce((a, b) => ((b.mag ?? -9) > (a.mag ?? -9) ? b : a));
    rememberOnset(seed.lat, seed.lon, span.onset);
  }

  const read = tagSource(
    readSwarm(quakes, radiusKm, capped),
    inAleutians(opts.lat, opts.lon) ? "the Alaska Earthquake Center" : "the USGS catalog",
  );
  read.authority = inAleutians(opts.lat, opts.lon) ? "ak" : "usgs";
  return read;
}
