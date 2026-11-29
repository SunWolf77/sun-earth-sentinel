import { useState } from "react";
import { Loader2, Map as MapIcon } from "lucide-react";
import { useObservatory } from "@/store/observatory";
import { fetchSwarm, type SwarmQuake, type SwarmRead } from "@/lib/seismology/swarmGeometry";

function magLabel(m: number | null): string {
  return m != null && Number.isFinite(m) ? `M${m.toFixed(1)}` : "M–";
}

function depthColor(depth: number, min: number, max: number): string {
  const t = max > min ? (depth - min) / (max - min) : 0.5;
  const hue = 185 - t * 150;
  return `hsl(${hue} 75% 58%)`;
}

function MapPlot({ read }: { read: SwarmRead }) {
  const pts = read.points;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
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
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-64 w-full rounded-md border border-border/70 bg-bg/40">
      <text x="12" y="14" fill="currentColor" fontSize="10" opacity="0.6">
        North up · km from the centroid · color is depth
      </text>
      {pts.map((p) => (
        <circle
          key={p.id}
          cx={sx(p.x)}
          cy={sy(p.y)}
          r={p.mag != null && p.mag >= 4.5 ? 5 : 2.6}
          fill={depthColor(p.depthKm, read.depthMin, read.depthMax)}
          opacity="0.9"
        >
          <title>
            {magLabel(p.mag)} · {p.depthKm.toFixed(1)} km · {p.place}
          </title>
        </circle>
      ))}
    </svg>
  );
}

function DepthPlot({ read }: { read: SwarmRead }) {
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
    <svg viewBox={`0 0 ${w} ${h}`} className="h-56 w-full rounded-md border border-border/70 bg-bg/40">
      <text x="12" y="14" fill="currentColor" fontSize="10" opacity="0.6">
        Along the long axis · deeper downward · color is time
      </text>
      {pts.map((p: SwarmQuake) => (
        <circle key={p.id} cx={sx(p.along)} cy={sy(p.depthKm)} r={p.mag != null && p.mag >= 4.5 ? 5 : 2.6} fill={timeColor(p.time)}>
          <title>
            {magLabel(p.mag)} · {p.depthKm.toFixed(1)} km
          </title>
        </circle>
      ))}
    </svg>
  );
}

export function SwarmGeometryDesk() {
  const picked = useObservatory((s) => s.pickedEvent);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [read, setRead] = useState<SwarmRead | null>(null);
  const [forId, setForId] = useState<string | null>(null);

  const run = async () => {
    if (busy || !picked?.time) return;
    setBusy(true);
    setErr(null);
    try {
      const next = await fetchSwarm({ lat: picked.lat, lon: picked.lon, time: picked.time });
      setRead(next);
      setForId(picked.id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Catalog failed");
      setRead(null);
    } finally {
      setBusy(false);
    }
  };

  const stale = read != null && forId !== picked?.id;

  return (
    <section className="rounded-xl border border-border bg-panel p-3 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-fg">Swarm geometry</h3>
          <p className="mt-0.5 text-[0.65rem] leading-snug text-dim">
            USGS events within 15 km of the selected quake, from 7 days before it until now.
            This is the swarm. The waveform button above is one station on one origin.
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
      </div>

      {!picked && (
        <p className="mt-2 text-[0.68rem] text-dim">Select a quake in the Waveform list first.</p>
      )}
      {picked && (
        <p className="mt-2 text-[0.68rem] text-muted">
          Center: {magLabel(picked.mag)} · {picked.place}
        </p>
      )}
      {err && <p className="mt-2 text-[0.68rem] text-danger">{err}</p>}
      {stale && (
        <p className="mt-2 text-[0.65rem] text-warn">The selection changed. Map again to move the box.</p>
      )}

      {read && !stale && (
        <div className="mt-3 space-y-2">
          <p className="text-[0.75rem] leading-relaxed text-fg">{read.sentence}</p>
          <dl className="grid grid-cols-2 gap-1.5 text-center text-[0.65rem] sm:grid-cols-4">
            <Stat label="Events" value={String(read.n)} />
            <Stat label="M3+" value={String(read.nM3)} />
            <Stat label="M4+" value={String(read.nM4)} />
            <Stat
              label="Long axis"
              value={read.axisRatio != null ? `${read.axisRatio.toFixed(1)}×` : "—"}
            />
          </dl>
          {read.n >= 5 && (
            <div className="grid gap-2 lg:grid-cols-2">
              <MapPlot read={read} />
              <DepthPlot read={read} />
            </div>
          )}
        </div>
      )}
    </section>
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
