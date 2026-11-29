/**
 * Wilber 3 / EarthScope SAC, read in the browser.
 * Header only plus a short analysis window. Raw counts, no instrument correction.
 */

const HDR = 632;
const UNDEF = -12345;

export type SacTrace = {
  name: string;
  net: string;
  sta: string;
  loc: string;
  cha: string;
  delta: number;
  npts: number;
  b: number | null;
  o: number | null;
  a: number | null;
  stla: number | null;
  stlo: number | null;
  stel: number | null;
  gcarc: number | null;
  distKm: number | null;
  az: number | null;
  kevnm: string;
  /** Samples in the analysis window, not the whole file. */
  samples: number[];
  sps: number;
  /** Seconds from the start of the file to the first sample kept. */
  windowStartS: number;
  /** What the window was lined up on. */
  windowOn: "P" | "origin" | "start";
};

export type SacFail = { name: string; error: string };

function num(view: DataView, byte: number, le: boolean): number | null {
  const v = view.getFloat32(byte, le);
  if (!Number.isFinite(v) || v <= UNDEF) return null;
  return v;
}

function str(view: DataView, byte: number, len: number): string {
  let s = "";
  for (let i = 0; i < len; i++) {
    const c = view.getUint8(byte + i);
    if (c === 0) break;
    s += String.fromCharCode(c);
  }
  return s.trim();
}

function endian(view: DataView): boolean | null {
  const le = view.getInt32(280 + 6 * 4, true);
  if (le === 6) return true;
  const be = view.getInt32(280 + 6 * 4, false);
  if (be === 6) return false;
  return null;
}

/** One SAC file. Returns an error string when the header is not SAC. */
export function parseSac(buf: ArrayBuffer, name = "trace.sac"): SacTrace | SacFail {
  if (buf.byteLength < HDR) return { name, error: "Too short to be SAC" };
  const view = new DataView(buf);
  const le = endian(view);
  if (le == null) return { name, error: "Not a SAC header" };

  const i32 = (i: number) => view.getInt32(280 + i * 4, le);
  const f = (i: number) => num(view, i * 4, le);
  const npts = i32(9);
  if (npts < 16 || npts > 8_000_000) return { name, error: "Sample count is not usable" };
  if (buf.byteLength < HDR + npts * 4) return { name, error: "File ends before the samples" };

  const delta = f(0);
  if (delta == null || delta <= 0 || delta > 60) return { name, error: "Sample interval is missing" };

  const b = f(5);
  const o = f(7);
  const a = f(8);
  // Wilber files start before P. Score the arrival, not the minutes of noise in front of it.
  const preS = 20;
  const postS = 120;
  let start = 0;
  let windowOn: "P" | "origin" | "start" = "start";
  if (a != null && b != null) {
    const at = Math.round((a - preS - b) / delta);
    if (at < npts - 16) {
      start = Math.max(0, at);
      windowOn = "P";
    }
  } else if (o != null && b != null) {
    const at = Math.round((o - b) / delta);
    if (at > 0 && at < npts - 16) {
      start = at;
      windowOn = "origin";
    }
  }
  const spanS = windowOn === "P" ? preS + postS : 60;
  const want = Math.min(npts - start, Math.max(16, Math.round(spanS / delta)));
  const cap = 8000;
  const step = Math.max(1, Math.ceil(want / cap));
  const samples: number[] = [];
  for (let i = 0; i < want; i += step) {
    samples.push(view.getFloat32(HDR + (start + i) * 4, le));
  }

  const net = str(view, 440 + 8 + 16 + 8 + 8 + 8 + 80 + 8 + 8 + 8 + 8, 8);
  const sta = str(view, 440, 8);
  const cha = str(view, 440 + 8 + 16 + 8 + 8 + 8 + 80 + 8 + 8 + 8, 8);
  const loc = str(view, 440 + 8 + 16, 8);

  return {
    name,
    net,
    sta,
    loc,
    cha,
    delta: delta * step,
    npts,
    b,
    o,
    a,
    stla: f(31),
    stlo: f(32),
    stel: f(33),
    gcarc: f(53),
    distKm: f(50),
    az: f(51),
    kevnm: str(view, 448, 16),
    samples,
    sps: 1 / (delta * step),
    windowStartS: start * delta,
    windowOn,
  };
}

export function isSacTrace(v: SacTrace | SacFail): v is SacTrace {
  return "samples" in v;
}

/** Travel time from the SAC header, only when Wilber wrote both the origin and a pick. */
export function headerPickS(tr: SacTrace): number | null {
  if (tr.o == null || tr.a == null) return null;
  const dt = tr.a - tr.o;
  return dt >= 0 && dt < 3600 ? dt : null;
}
