import { useMemo, useState } from "react";
import { bandPercents, rfftMag, sparkBins } from "@/lib/seismology/harmonicSpectrum";
import { headerPickS, isSacTrace, parseSac, type SacTrace } from "@/lib/seismology/sac";

type Row = SacTrace & {
  tremorPct: number;
  mixedPct: number;
  fracturePct: number;
};

function isVertical(cha: string): boolean {
  return cha.toUpperCase().endsWith("Z");
}

function idOf(tr: SacTrace): string {
  return `${tr.net || "—"}.${tr.sta || tr.name}.${tr.loc || "--"}.${tr.cha || "—"}`;
}

async function readFiles(list: FileList | File[]): Promise<{ rows: Row[]; failed: string[] }> {
  const files = [...list].slice(0, 40);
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
    .sort((a, b) => (a.gcarc ?? 999) - (b.gcarc ?? 999))
    .slice(0, 12);
  const rows: Row[] = use.map((tr) => {
    const spec = rfftMag(tr.samples, tr.delta);
    return { ...tr, ...bandPercents(spec) };
  });
  return { rows, failed };
}

export function SacDrop() {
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

  const row = rows.find((r) => idOf(r) === picked) ?? rows[0] ?? null;
  const spark = useMemo(() => {
    if (!row) return [];
    return sparkBins(rfftMag(row.samples, row.delta));
  }, [row]);
  const maxA = spark.reduce((m, b) => Math.max(m, b.a), 0) || 1;
  const wave = useMemo(() => {
    if (!row) return [];
    const n = 160;
    const step = Math.max(1, Math.floor(row.samples.length / n));
    const out: number[] = [];
    for (let i = 0; i < row.samples.length; i += step) out.push(row.samples[i]!);
    return out.slice(0, n);
  }, [row]);
  const waveMax = wave.reduce((m, v) => Math.max(m, Math.abs(v)), 0) || 1;
  const pickS = row ? headerPickS(row) : null;

  return (
    <div className="mt-3 border-t border-border/70 pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-[0.72rem] font-semibold uppercase tracking-wider text-primary">Wilber 3 SAC</h4>
          <p className="mt-0.5 text-[0.62rem] leading-snug text-dim">
            Drop the station files. Vertical channels, nearest first. Each trace is read from 20 s before the P marker to 2 min after it.
            Raw counts. No instrument correction.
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

      {rows.length > 0 && (
        <div className="mt-2 space-y-2">
          <p className="text-[0.65rem] text-muted">
            {rows.length} {rows[0] && isVertical(rows[0].cha) ? "vertical" : "trace"}
            {rows.length === 1 ? "" : "s"}
            {rows[0]?.gcarc != null ? ` · nearest ${rows[0].gcarc.toFixed(1)}°` : ""}
          </p>
          <ul className="max-h-40 space-y-0.5 overflow-auto">
            {rows.map((r) => {
              const on = row != null && idOf(r) === idOf(row);
              return (
                <li key={idOf(r) + r.name}>
                  <button
                    type="button"
                    onClick={() => setPicked(idOf(r))}
                    className={`flex w-full items-baseline justify-between gap-2 rounded px-1.5 py-1 text-left text-[0.65rem] ${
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
          {row && (
            <>
              <p className="font-mono text-[0.62rem] text-dim">
                {row.npts.toLocaleString()} samples · {row.sps.toFixed(1)} Hz
                {row.distKm != null ? ` · ${row.distKm.toFixed(0)} km` : ""}
                {row.windowOn === "P" ? " · on P" : row.windowOn === "origin" ? " · on origin" : " · file start"}
                {pickS != null ? ` · header pick ${pickS.toFixed(1)} s` : " · no header pick"}
              </p>
              <div className="grid grid-cols-3 gap-1.5 text-center text-[0.65rem]">
                <Band label="Tremor 0.5–5" pct={row.tremorPct} />
                <Band label="Mixed 5–15" pct={row.mixedPct} />
                <Band label="Fracture 15–40" pct={row.fracturePct} />
              </div>
              {wave.length > 0 && (
                <div className="flex h-14 items-center gap-px rounded-md border border-border/70 bg-bg/40 px-1">
                  {wave.map((v, i) => (
                    <div
                      key={i}
                      className="min-w-0 flex-1 bg-primary/80"
                      style={{ height: `${Math.max(4, (Math.abs(v) / waveMax) * 100)}%` }}
                    />
                  ))}
                </div>
              )}
              {spark.length > 0 && (
                <div className="flex h-10 items-end gap-px rounded-md border border-border/70 bg-bg/40 px-1 py-1">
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
                Tremor / mixed / fracture on the counts in the file. A high fracture share on a close station
                is the instrument and the path, not a fault name.
              </p>
            </>
          )}
        </div>
      )}
    </div>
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
