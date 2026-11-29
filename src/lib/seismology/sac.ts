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
  /** What the window was lined up on. est = distance only, not a pick. */
  windowOn: "P" | "est" | "origin" | "start";
  /** Seconds from the first kept sample to the arrival the window used. */
  pMarkS: number | null;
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

function clean(s: string): string {
  if (!s || s === "-12345" || s === "-12345.0") return "";
  return s;
}

function fromName(name: string): { net: string; sta: string; loc: string; cha: string } | null {
  const base = name.split(/[/\\]/).pop()?.replace(/\.sac$/i, "") ?? "";
  const p = base.split(".");
  const chan = (s: string) => /^[A-Z]{2}[A-Z0-9]$/.test(s.toUpperCase());
  const sta = (s: string) => /^[A-Z0-9]{3,5}$/.test(s.toUpperCase());
  // 2026.333.17.30.29.0000.IU.TUC.00.BHZ.M
  if (p.length >= 11 && /^\d{4}$/.test(p[0]!) && chan(p[9]!)) {
    return { net: p[6]!, sta: p[7]!, loc: p[8]!, cha: p[9]! };
  }
  // IU.TUC.00.BHZ.D.2026.332.173005 and IM.NV31..BHZ.D.2026.332.172937
  if (p.length >= 4 && sta(p[1]!) && chan(p[3]!)) {
    return { net: p[0]!, sta: p[1]!, loc: p[2]!, cha: p[3]! };
  }
  return null;
}

/** Rough P time so a Wilber file with no A marker still opens on the arrival. Not a pick. */
function pDelayS(distKm: number | null, gcarc: number | null): number | null {
  const deg = gcarc != null && gcarc > 0 ? gcarc : distKm != null ? distKm / 111.195 : null;
  if (deg == null || deg <= 0 || deg > 90) return null;
  if (deg < 1.2) return deg * 19;
  return 14 + deg * 13;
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
  const gcarc = f(53);
  const distKm = f(50);
  // Wilber often leaves A empty and writes the channel into the network slot.
  const preS = 20;
  const postS = 120;
  let start = 0;
  let windowOn: SacTrace["windowOn"] = "start";
  let pMarkS: number | null = null;
  const fileHas = (sec: number) => {
    const at = Math.round(sec / delta);
    return at > -npts && at < npts - 16;
  };
  if (a != null && b != null && fileHas(a - preS - b)) {
    start = Math.max(0, Math.round((a - preS - b) / delta));
    windowOn = "P";
    pMarkS = preS;
  } else if (o != null && b != null) {
    const delay = pDelayS(distKm, gcarc);
    const pFromStart = delay != null ? o - b + delay : null;
    if (pFromStart != null && fileHas(pFromStart - preS)) {
      start = Math.max(0, Math.round((pFromStart - preS) / delta));
      windowOn = "est";
      pMarkS = pFromStart - start * delta;
    } else if (fileHas(o - b) && o - b > 0) {
      start = Math.round((o - b) / delta);
      windowOn = "origin";
    }
  }
  const spanS = windowOn === "P" || windowOn === "est" ? preS + postS : 60;
  const want = Math.min(npts - start, Math.max(16, Math.round(spanS / delta)));
  const cap = 8000;
  const step = Math.max(1, Math.ceil(want / cap));
  const samples: number[] = [];
  for (let i = 0; i < want; i += step) {
    samples.push(view.getFloat32(HDR + (start + i) * 4, le));
  }

  let net = clean(str(view, 600, 8));
  let sta = clean(str(view, 440, 8));
  let loc = clean(str(view, 464, 8));
  let cha = clean(str(view, 592, 8));
  if (!cha && /^[A-Z]{2}[A-Z0-9]$/.test(net)) {
    cha = net;
    net = "";
  }
  const named = fromName(name);
  if (named) {
    net = named.net || net;
    sta = named.sta || sta;
    loc = named.loc || loc;
    cha = named.cha || cha;
  }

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
    gcarc,
    distKm,
    az: f(51),
    kevnm: clean(str(view, 448, 16)),
    samples,
    sps: 1 / (delta * step),
    windowStartS: start * delta,
    windowOn,
    pMarkS,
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
