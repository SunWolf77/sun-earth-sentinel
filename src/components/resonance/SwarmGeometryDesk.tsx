import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Expand, Loader2, Map as MapIcon, Minimize2, Pause, Play } from "lucide-react";
import { useObservatory } from "@/store/observatory";
import { fetchSwarm, type SwarmQuake, type SwarmRead, type RateRead } from "@/lib/seismology/swarmGeometry";
import { SwarmMap } from "@/components/resonance/SwarmMap";
import {
  fetchDayPatches,
  recordPatches,
  tallyLine,
  type DetectedPatch,
} from "@/lib/seismology/swarmDetect";
import { takeSwarmRequest } from "@/lib/map/swarmRequest";

function magLabel(m: number | null): string {
  return m != null && Number.isFinite(m) ? `M${m.toFixed(1)}` : "M–";
}

function MapPlot({ read, until, large }: { read: SwarmRead; until: number | null; large?: boolean }) {
  const pts = read.points;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let t0 = Infinity;
  let t1 = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
    t0 = Math.min(t0, p.time);
    t1 = Math.max(t1, p.time);
  }
  const pad = 1.5;
  minX -= pad;
  maxX += pad;
  minY -= pad;
  maxY += pad;
  const w = 360;
  const h = 280;
  const sx = (x: number) => ((x - minX) / (maxX - minX || 1)) * (w - 24) + 12;
  const sy = (y: number) => h - 16 - ((y - minY) / (maxY - minY || 1)) * (h - 28);
  const timeColor = (t: number) => {
    const u = t1 > t0 ? (t - t0) / (t1 - t0) : 1;
    return `hsl(${28 + u * 40} 90% ${46 + u * 14}%)`;
  };
  const visible = until == null ? pts : pts.filter((p) => p.time <= until);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={`${large ? "h-[min(72dvh,44rem)]" : "h-64"} w-full rounded-md border border-border/70 bg-[#071018]`}>
      <text x="12" y="14" fill="currentColor" fontSize="10" opacity="0.65">
        North up · km from the centroid · early dim, late bright
      </text>
      {visible.map((p) => {
        const big = p.mag != null && p.mag >= 4.5;
        return (
          <circle
            key={p.id}
            cx={sx(p.x)}
            cy={sy(p.y)}
            r={big ? 5.5 : 2.8}
            fill={timeColor(p.time)}
            stroke={big ? "white" : "none"}
            strokeWidth={big ? 1 : 0}
          >
            <title>
              {magLabel(p.mag)} · {p.depthKm.toFixed(1)} km · {p.place}
            </title>
          </circle>
        );
      })}
    </svg>
  );
}

function SwarmStage({ read, large }: { read: SwarmRead; large?: boolean }) {
  const ordered = useMemo(
    () => [...read.points].sort((a, b) => a.time - b.time),
    [read],
  );
  const [cursor, setCursor] = useState(Math.max(0, ordered.length - 1));
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    setCursor(Math.max(0, ordered.length - 1));
    setPlaying(false);
  }, [ordered]);

  useEffect(() => {
    if (!playing) return;
    // One event per beat. Aim for ~25 s on a short sequence, never faster than 450 ms,
    // and never skip events so a 10-event box does not finish in a second.
    const beat = Math.max(450, Math.min(900, Math.round(25000 / Math.max(1, ordered.length))));
    const id = window.setInterval(() => {
      setCursor((c) => Math.min(ordered.length - 1, c + 1));
    }, beat);
    return () => window.clearInterval(id);
  }, [playing, ordered.length]);

  useEffect(() => {
    if (playing && cursor >= ordered.length - 1) setPlaying(false);
  }, [cursor, ordered.length, playing]);

  const at = ordered[Math.min(cursor, ordered.length - 1)];
  const atEnd = cursor >= ordered.length - 1;
  const shown = ordered.filter((p) => p.time <= (at?.time ?? Infinity)).length;
  const when = at
    ? new Date(at.time).toISOString().slice(5, 16).replace("T", " ") + " UTC"
    : "";

  return (
    <div
      className={
        large
          ? "flex h-full min-h-0 flex-col gap-2 lg:grid lg:grid-cols-[minmax(0,1.7fr)_minmax(16rem,0.85fr)] lg:grid-rows-[minmax(0,1fr)_auto]"
          : "grid gap-2 lg:grid-cols-2"
      }
    >
      <div className={large ? "min-h-0 min-w-0 flex-1 lg:row-start-1 lg:h-full" : "min-w-0"}>
        {large ? (
          <SwarmMap
            points={read.points}
            until={atEnd ? null : (at?.time ?? null)}
            t0={ordered[0]?.time ?? 0}
            t1={ordered[ordered.length - 1]?.time ?? 0}
            className="h-full min-h-[12rem] w-full overflow-hidden rounded-md"
          />
        ) : (
          <MapPlot read={read} until={atEnd ? null : (at?.time ?? null)} />
        )}
      </div>
      <div
        className={`relative z-20 flex shrink-0 touch-manipulation items-center gap-2 rounded-md bg-[#050a14] py-1 ${large ? "lg:col-start-1 lg:row-start-2 lg:mt-0" : "mt-1.5"}`}
        onPointerDown={(e) => e.stopPropagation()}
      >
            <button
              type="button"
              className="ww-btn ww-btn--compact min-h-11 shrink-0 px-3 text-[0.7rem]"
              onClick={() => {
                if (atEnd) setCursor(0);
                setPlaying((v) => !v);
              }}
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {playing ? "Pause" : atEnd ? "Replay" : "Play"}
            </button>
            <label className="flex min-w-0 flex-1 flex-col justify-center">
              <input
                type="range"
                min={0}
                max={Math.max(0, ordered.length - 1)}
                value={Math.min(cursor, Math.max(0, ordered.length - 1))}
                onChange={(e) => {
                  setPlaying(false);
                  setCursor(Number(e.target.value));
                }}
                aria-label="Sequence time"
                className="h-11 w-full cursor-pointer accent-sky-400"
                style={{ touchAction: "pan-x" }}
              />
              <span className="text-right font-mono text-[0.65rem] leading-none text-dim">
                {shown}/{ordered.length}
                {when ? ` · ${when}` : ""}
              </span>
            </label>
      </div>
      <div className={large ? "shrink-0 lg:col-start-2 lg:row-span-2 lg:h-full lg:min-h-0" : ""}>
        {large ? (
          <>
            <details className="lg:hidden">
              <summary className="cursor-pointer py-1 text-[0.68rem] text-dim">Depth along the long axis</summary>
              <DepthPlot read={read} />
            </details>
            <div className="hidden h-full min-h-0 lg:block">
              <DepthPlot read={read} large />
            </div>
          </>
        ) : (
          <DepthPlot read={read} />
        )}
      </div>
    </div>
  );
}
function DepthPlot({ read, large }: { read: SwarmRead; large?: boolean }) {
  const pts = read.points;
  let minA = Infinity;
  let maxA = -Infinity;
  let t0 = Infinity;
  let t1 = -Infinity;
  for (const p of pts) {
    minA = Math.min(minA, p.along);
    maxA = Math.max(maxA, p.along);
    t0 = Math.min(t0, p.time);
    t1 = Math.max(t1, p.time);
  }
  const pad = 0.8;
  minA -= pad;
  maxA += pad;
  const w = 360;
  const h = 240;
  const sx = (a: number) => ((a - minA) / (maxA - minA || 1)) * (w - 28) + 16;
  const sy = (d: number) => 16 + ((d - read.depthMin) / (read.depthMax - read.depthMin || 1)) * (h - 32);
  const timeColor = (t: number) => {
    const u = t1 > t0 ? (t - t0) / (t1 - t0) : 1;
    return `hsl(${210 - u * 40} 80% ${48 + u * 16}%)`;
  };
  return (
    <figure className={`flex min-h-0 flex-col ${large ? "h-full" : ""}`}>
      <figcaption className="mb-1 text-[0.65rem] text-dim">
        Along the long axis · deeper downward · color is time
      </figcaption>
      <svg viewBox={`0 0 ${w} ${h}`} className={`${large ? "min-h-0 flex-1" : "h-56"} w-full rounded-md border border-border/70 bg-bg/40`}>
      {pts.map((p: SwarmQuake) => (
        <circle key={p.id} cx={sx(p.along)} cy={sy(p.depthKm)} r={p.mag != null && p.mag >= 4.5 ? 5 : 2.6} fill={timeColor(p.time)}>
          <title>
            {magLabel(p.mag)} · {p.depthKm.toFixed(1)} km
          </title>
        </circle>
      ))}
    </svg>
    </figure>
  );
}

function radiusFor(mag: number | null): number {
  if (mag == null) return 15;
  if (mag >= 7) return 200;
  if (mag >= 6) return 120;
  if (mag >= 5.5) return 80;
  return 15;
}

export function SwarmGeometryDesk() {
  const picked = useObservatory((s) => s.pickedEvent);
  const pickEvent = useObservatory((s) => s.pickEvent);
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [read, setRead] = useState<SwarmRead | null>(null);
  const [forId, setForId] = useState<string | null>(null);
  const [patches, setPatches] = useState<DetectedPatch[]>([]);
  const [tally, setTally] = useState<string | null>(null);
  const [full, setFull] = useState(false);

  const runAt = async (lat: number, lon: number, time: number, id: string, mag: number | null) => {
    setBusy(true);
    setErr(null);
    try {
      const next = await fetchSwarm({ lat, lon, time, radiusKm: radiusFor(mag) });
      if (next.authority === "ak" && next.points.length) {
        const top = [...next.points].sort((a, b) => (b.mag ?? 0) - (a.mag ?? 0))[0]!;
        pickEvent({
          id: top.id,
          lat: top.lat,
          lon: top.lon,
          mag: top.mag,
          place: top.place,
          depth: top.depthKm,
          time: top.time,
        });
        setForId(top.id);
      } else {
        setForId(id);
      }
      setRead(next);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Catalog failed");
      setRead(null);
    } finally {
      setBusy(false);
    }
  };

  const run = async () => {
    if (busy || !picked?.time) return;
    await runAt(picked.lat, picked.lon, picked.time, picked.id, picked.mag);
  };

  const scan = async () => {
    if (scanning) return;
    setScanning(true);
    setErr(null);
    try {
      const found = await fetchDayPatches();
      setPatches(found);
      setTally(tallyLine(recordPatches(found)));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Scan failed");
    } finally {
      setScanning(false);
    }
  };

  const openPatch = (p: DetectedPatch) => {
    pickEvent({
      id: p.id,
      lat: p.eventLat,
      lon: p.eventLon,
      mag: p.magMax,
      place: p.place,
      depth: p.depth,
      time: p.time,
    });
    void runAt(p.eventLat, p.eventLon, p.time, p.id, p.magMax);
  };

  const stale = read != null && forId !== picked?.id;

  const runAtRef = useRef(runAt);
  runAtRef.current = runAt;
  useEffect(() => {
    const go = () => {
      const pin = takeSwarmRequest();
      if (!pin?.time) return;
      void runAtRef.current(pin.eventLat, pin.eventLon, pin.time, pin.id, pin.magMax);
    };
    go();
    window.addEventListener("ww-swarm-analyse", go);
    return () => window.removeEventListener("ww-swarm-analyse", go);
  }, []);

  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFull(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [full]);

  return (
    <section className="rounded-xl border border-border bg-panel p-3 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-fg">Swarm geometry</h3>
          <p className="mt-0.5 text-[0.65rem] leading-snug text-dim">
            One sequence, not one row per day or per aftershock. The live map marks it as an earthquake swarm.
            Aleutians use the Alaska Earthquake Center catalog, not the USGS preferred point.
            From 48 hours before the largest shock through now. An M7 keeps 200 km.
            The rate line says whether the count is falling, holding, or rising, and a next-day range if that pace continues.
            The run is kept from its first event. It stays listed until a week passes with nothing in the patch.
          </p>
        </div>
        <button
          type="button"
          className="ww-btn min-h-9 shrink-0 text-[0.68rem]"
          disabled={!picked?.time || busy}
          onClick={() => void run()}
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MapIcon className="h-3.5 w-3.5" />}
          Map this swarm
        </button>
        <button
          type="button"
          className="ww-btn min-h-9 shrink-0 text-[0.68rem]"
          disabled={scanning}
          onClick={() => void scan()}
        >
          {scanning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MapIcon className="h-3.5 w-3.5" />}
          Scan the week
        </button>
      </div>

      {!picked && patches.length === 0 && (
        <p className="mt-2 text-[0.68rem] text-dim">
          Select a quake in the Waveform list, or scan the week for a dense patch.
        </p>
      )}
      {picked && (
        <p className="mt-2 text-[0.68rem] text-muted">
          Center: Earthquake swarm · {magLabel(picked.mag)} · {picked.place}
        </p>
      )}
      {err && <p className="mt-2 text-[0.68rem] text-danger">{err}</p>}
      {tally ? <p className="mt-2 text-[0.68rem] leading-snug text-muted">{tally}</p> : null}
      {patches.length > 0 && (
        <ul className="mt-2 space-y-0.5">
          {patches.map((p) => (
            <li key={`${p.lat.toFixed(2)},${p.lon.toFixed(2)}`}>
              <button
                type="button"
                onClick={() => openPatch(p)}
                className="flex w-full items-baseline justify-between gap-2 rounded px-1.5 py-1 text-left text-[0.68rem] text-muted hover:bg-primary/10"
              >
                <span className="min-w-0 truncate">
                  Earthquake swarm · {p.n} events · {p.magMax != null ? `M${p.magMax.toFixed(1)}` : "M–"} · {p.radiusKm} km · {p.place}
                </span>
                <span className="shrink-0 font-mono text-[0.6rem] text-dim">open</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {patches.length === 0 && tally && (
        <p className="mt-1 text-[0.65rem] text-dim">No dense patch, and no M5.5 sequence of 3 or more M4+ events within 80 km, in the past week.</p>
      )}
      {stale && (
        <p className="mt-2 text-[0.65rem] text-warn">The selection changed. Map again to move the box.</p>
      )}

      {read && !stale && (
        <div className="mt-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <dl className="grid min-w-0 flex-1 grid-cols-2 gap-1.5 text-center text-[0.65rem] sm:grid-cols-4">
              <Stat label="Events" value={String(read.n)} />
              <Stat label="M3+" value={String(read.nM3)} />
              <Stat label="M4+" value={String(read.nM4)} />
              <Stat label="Long axis" value={read.axisRatio != null ? `${read.axisRatio.toFixed(1)}×` : "—"} />
            </dl>
            <button
              type="button"
              role="switch"
              aria-checked={full}
              className="ww-btn min-h-9 shrink-0 text-[0.68rem]"
              onClick={() => setFull((v) => !v)}
            >
              <Expand className="h-3.5 w-3.5" />
              Expand
            </button>
          </div>
          {read.n >= 5 && !full && <SwarmStage read={read} />}
          {read.onset != null && read.latest != null && (
            <p className="text-[0.68rem] leading-snug text-muted">
              From {new Date(read.onset).toISOString().slice(0, 10)} through {new Date(read.latest).toISOString().slice(0, 10)}. The start stays in the count. A week with no events in the patch is what ends it.
            </p>
          )}
          <RateBlock rate={read.rate} />
          <details className="text-[0.72rem] leading-relaxed text-muted">
            <summary className="cursor-pointer text-[0.68rem] text-dim">What the points show</summary>
            <p className="mt-1 text-fg">{read.sentence}</p>
            {read.sequence && <p className="mt-1">{read.sequence}</p>}
          </details>
        </div>
      )}
      {full &&
        read &&
        !stale &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[1400] flex min-h-0 flex-col gap-2 overflow-hidden bg-[#050a14] p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4"
            role="dialog"
            aria-label="Swarm"
          >
            <div className="flex shrink-0 items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="truncate text-sm font-semibold text-primary">
                  {picked ? `Earthquake swarm · ${magLabel(picked.mag)} · ${picked.place}` : "Earthquake swarm"}
                </h2>
                <p className="mt-0.5 text-[0.68rem] text-muted">
                  {read.n} in {read.radiusKm} km · {read.nM3} M3+ · {read.nM4} M4+ · long axis {read.axisRatio != null ? `${read.axisRatio.toFixed(1)}×` : "—"} · median depth {read.depthMedian.toFixed(1)} km
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={full}
                className="ww-btn min-h-11 shrink-0 text-[0.68rem]"
                onClick={() => setFull(false)}
              >
                <Minimize2 className="h-3.5 w-3.5" />
                Minimise
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-hidden">
              {read.n >= 5 && <SwarmStage read={read} large />}
            </div>
            <div className="shrink-0 space-y-1">
              <p className="text-[0.78rem] font-medium leading-snug text-fg">{read.rate.headline}</p>
              <p className="line-clamp-3 text-[0.68rem] leading-snug text-muted">{read.rate.detail}</p>
              <p className="line-clamp-2 text-[0.62rem] leading-snug text-dim">{read.sentence}</p>
            </div>
          </div>,
          document.body,
        )}
    </section>
  );
}

function RateBlock({ rate }: { rate: RateRead }) {
  const max = Math.max(1, ...rate.days.map((d) => d.n));
  const word = rate.call === "building" ? "Building" : rate.call === "fading" ? "Fading" : rate.call === "steady" ? "Steady" : "Too soon";
  return (
    <div className="rounded-md border border-border/80 bg-bg/40 px-2.5 py-2">
      <p className="text-[0.6rem] font-semibold uppercase tracking-wide text-dim">{word}</p>
      <p className="mt-0.5 text-[0.78rem] font-medium leading-snug text-fg">{rate.headline}</p>
      {rate.days.length > 1 && (
        <div className="mt-2 flex h-9 items-end gap-0.5" aria-label="Events per day above the catalog floor">
          {rate.days.map((d) => (
            <div key={d.label} className="flex h-full min-w-0 flex-1 flex-col justify-end" title={`${d.label}: ${d.n}`}>
              <div
                className="w-full rounded-sm bg-primary/70"
                style={{ height: `${Math.max(6, (d.n / max) * 100)}%` }}
              />
            </div>
          ))}
        </div>
      )}
      {rate.days.length > 1 && (
        <p className="mt-0.5 flex justify-between font-mono text-[0.55rem] text-dim">
          <span>{rate.days[0]!.label}</span>
          <span>{rate.days[rate.days.length - 1]!.label}{rate.floor ? ` · ${rate.floor}+ per day` : ""}</span>
        </p>
      )}
      <p className="mt-1.5 text-[0.68rem] leading-relaxed text-muted">{rate.detail}</p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-border/80 bg-bg/50 px-1.5 py-1.5">
      <dt className="text-dim">{label}</dt>
      <dd className="font-mono text-sm font-semibold text-fg">{value}</dd>
    </div>
  );
}