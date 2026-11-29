import { useEffect, useMemo, useRef, useState } from "react";
import { bandPercents, rfftMag, sparkBins } from "@/lib/seismology/harmonicSpectrum";
import { isSacTrace, parseSac, type SacTrace } from "@/lib/seismology/sac";

type Row = SacTrace & {
  tremorPct: number;
  mixedPct: number;
  fracturePct: number;
};

function isVertical(cha: string): boolean {
  return cha.toUpperCase().endsWith("Z");
}

function idOf(tr: SacTrace): string {
  return `${tr.net || "—"}.${tr.sta || tr.name}.${tr.loc}.${tr.cha || "—"}`;
}

function degOf(tr: SacTrace): number {
  if (tr.gcarc != null && tr.gcarc > 0) return tr.gcarc;
  if (tr.distKm != null && tr.distKm > 0) return tr.distKm / 111.195;
  return 999;
}

function windowLabel(on: SacTrace["windowOn"]): string {
  if (on === "P") return "header P";
  if (on === "est") return "estimated P, not a pick";
  if (on === "origin") return "origin only — arrival not in this file";
  return "file start";
}

async function readFiles(list: FileList | File[]): Promise<{ rows: Row[]; failed: string[] }> {
  const files = [...list].slice(0, 48);
  const failed: string[] = [];
  const traces: SacTrace[] = [];
  for (const file of files) {
    const buf = await file.arrayBuffer();
    const parsed = parseSac(buf, file.name);
    if (!isSacTrace(parsed)) {
      failed.push(`${file.name}: ${parsed.error}`);
      continue;
    }
    traces.push(parsed);
  }
  const verticals = traces.filter((t) => isVertical(t.cha));
  const use = (verticals.length ? verticals : traces)
    .slice()
    .sort((a, b) => degOf(a) - degOf(b))
    .slice(0, 24);
  const rows: Row[] = use.map((tr) => {
    const spec = rfftMag(tr.samples, tr.delta);
    return { ...tr, ...bandPercents(spec) };
  });
  return { rows, failed };
}

export function SacDrop() {
  const rootRef = useRef<HTMLElement>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [failed, setFailed] = useState<string[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const onFiles = async (list: FileList | null) => {
    if (!list?.length) return;
    setBusy(true);
    setNote(null);
    try {
      const next = await readFiles(list);
      setRows(next.rows);
      setFailed(next.failed);
      setPicked(next.rows[0] ? idOf(next.rows[0]) : null);
      if (!next.rows.length) setNote("None of those files had a SAC header.");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (rows.length) rootRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [rows.length]);

  const row = rows.find((r) => idOf(r) === picked) ?? rows[0] ?? null;
  const spark = useMemo(() => {
    if (!row) return [];
    return sparkBins(rfftMag(row.samples, row.delta));
  }, [row]);
  const maxA = spark.reduce((m, b) => Math.max(m, b.a), 0) || 1;
  const wave = useMemo(() => {
    if (!row) return [];
    const n = 480;
    const step = Math.max(1, Math.floor(row.samples.length / n));
    const out: number[] = [];
    for (let i = 0; i < row.samples.length; i += step) out.push(row.samples[i]!);
    return out.slice(0, n);
  }, [row]);
  const waveMax = wave.reduce((m, v) => Math.max(m, Math.abs(v)), 0) || 1;
  const pts = wave.map((v, i) => `${i},${50 - (v / waveMax) * 46}`).join(" ");
  const pX =
    row?.pMarkS != null && row.samples.length > 1
      ? (row.pMarkS / (row.samples.length * row.delta)) * Math.max(1, wave.length - 1)
      : null;

  return (
    <section ref={rootRef} className="border-t border-border bg-bg px-3 py-3 sm:px-4 sm:py-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-primary">Wilber 3 SAC</h3>
          <p className="mt-0.5 max-w-xl text-[0.65rem] leading-snug text-dim">
            Vertical channels, nearest first. 20 seconds before the arrival and 2 minutes after.
            If the file has no P marker, the arrival is estimated from distance. Raw counts.
          </p>
        </div>
        <label className="ww-btn min-h-9 cursor-pointer text-[0.68rem]">
          {busy ? "Reading…" : "Open SAC"}
          <input
            type="file"
            accept=".sac,.SAC,application/octet-stream"
            multiple
            className="sr-only"
            onChange={(e) => void onFiles(e.target.files)}
          />
        </label>
      </div>

      {note && <p className="mt-2 text-[0.68rem] text-warn">{note}</p>}
      {failed.length > 0 && (
        <p className="mt-2 text-[0.62rem] text-dim">
          Skipped {failed.length}: {failed.slice(0, 2).join(" · ")}
        </p>
      )}

      {rows.length > 0 && row && (
        <div className="mt-3 grid items-start gap-3 lg:grid-cols-[18rem_minmax(0,1fr)]">
          <div>
            <p className="text-[0.65rem] text-muted">
              {rows.length} {isVertical(rows[0]!.cha) ? "vertical" : "trace"}
              {rows.length === 1 ? "" : "s"}
              {rows[0]?.gcarc != null ? ` · nearest ${rows[0].gcarc.toFixed(1)}°` : ""}
            </p>
            <ul className="mt-1 max-h-[28rem] space-y-0.5 overflow-auto rounded-md border border-border/70 p-1">
              {rows.map((r) => {
                const on = idOf(r) === idOf(row);
                return (
                  <li key={idOf(r) + r.name}>
                    <button
                      type="button"
                      onClick={() => setPicked(idOf(r))}
                      className={`flex w-full items-baseline justify-between gap-2 rounded px-1.5 py-1.5 text-left text-[0.68rem] ${
                        on ? "bg-primary/15 text-fg" : "text-muted"
                      }`}
                    >
                      <span className="min-w-0 truncate font-mono">
                        {idOf(r)}
                        {r.gcarc != null ? ` · ${r.gcarc.toFixed(1)}°` : ""}
                      </span>
                      <span className="shrink-0 font-mono text-dim">
                        {r.tremorPct.toFixed(0)}/{r.mixedPct.toFixed(0)}/{r.fracturePct.toFixed(0)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="min-w-0 space-y-2">
            <p className="font-mono text-[0.65rem] text-dim">
              {idOf(row)} · {(row.samples.length * row.delta).toFixed(0)} s in view · file{" "}
              {row.npts.toLocaleString()} samples · {row.sps.toFixed(1)} Hz
              {row.distKm != null ? ` · ${row.distKm.toFixed(0)} km` : ""}
              {" · "}
              {windowLabel(row.windowOn)}
            </p>
            <div className="grid grid-cols-3 gap-1.5 text-center text-[0.65rem]">
              <Band label="Tremor 0.5–5" pct={row.tremorPct} />
              <Band label="Mixed 5–15" pct={row.mixedPct} />
              <Band label="Fracture 15–40" pct={row.fracturePct} />
            </div>
            {wave.length > 1 && (
              <svg
                viewBox={`0 0 ${wave.length - 1} 100`}
                preserveAspectRatio="none"
                className="h-52 w-full rounded-md border border-border/70 bg-bg/40"
                role="img"
                aria-label="Seismogram"
              >
                <line x1="0" x2={wave.length - 1} y1="50" y2="50" stroke="currentColor" strokeOpacity="0.25" />
                {pX != null && (
                  <line x1={pX} x2={pX} y1="4" y2="96" stroke="currentColor" strokeOpacity="0.45" strokeDasharray="2 2" />
                )}
                <polyline fill="none" stroke="currentColor" strokeWidth="1" className="text-primary" points={pts} />
              </svg>
            )}
            {spark.length > 0 && (
              <div className="flex h-16 items-end gap-px rounded-md border border-border/70 bg-bg/40 px-1 py-1">
                {spark.map((b, i) => (
                  <div
                    key={i}
                    className="min-w-0 flex-1 rounded-sm bg-accent/70"
                    style={{ height: `${Math.max(4, (b.a / maxA) * 100)}%` }}
                    title={`${b.f.toFixed(2)} Hz`}
                  />
                ))}
              </div>
            )}
            <p className="text-[0.58rem] leading-snug text-dim">
              The dashed line is the arrival the window used. Tremor / mixed / fracture are shares of the counts
              in that window. Not a fault name, and not an instrument-corrected record.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}

function Band({ label, pct }: { label: string; pct: number }) {
  return (
    <div className="rounded-md border border-border/80 bg-bg/50 px-1.5 py-1.5">
      <div className="text-[0.55rem] text-dim">{label}</div>
      <div className="font-mono text-sm font-semibold text-fg">{pct.toFixed(1)}%</div>
    </div>
  );
}
