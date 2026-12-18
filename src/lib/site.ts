/**
 * Public site identity for Open Graph / X (Twitter) cards.
 *
 * IMPORTANT: Twitterbot does NOT run JS. SSR head tags must use the public
 * production origin. Bump ogImageVersion when branding or image changes.
 * Bump APP_VERSION on each intentional production ship (Vercel).
 *
 * Public host: https://wolfwatch.site (vercel.app redirects here)
 */

/** Live production origin (no trailing slash). Canonical for share cards. */
export const PRODUCTION_ORIGIN = "https://wolfwatch.site";

/**
 * Public product version — bump on ship so About / cache-bust links show the release.
 * 1.29.0: first-visit mobile folder coach (dock + Pulse).
 * 1.29.1: last-good catalog on first paint; Esri street/dark tiles (Carto keyless).
 * 1.29.2: Darwin VAAC (Anak Krakatau); volcano LOOK decays with the VAA, not a July note.
 * 1.29.3: Pulse/LOOK caps — Darwin standing VAAs stay listed, only FL200+/RED raise the desk.
 * 1.29.4: mobile map-first chrome — Pulse overlay, desk fades on pan, folders icon-only.
 * 1.29.5: proxy fallback — retry + last-good on magneto, solar, VAAC, INGV, GeoNet, IRIS.
 * 1.29.6: TanStack Start >=1.168.60 (CVE-2026-102989) so Vercel will deploy.
 * 1.29.7: Rhythm “Pick an event” opens the live map instead of a dead button.
 * 1.29.9: 3D globe chunk retry + SW asset fetch retry (mobile dynamic import).
 * 1.29.8: Waveform button stays enabled and reads nearest BHZ (newest M4.5+ if none selected).
 * 1.30.0: public host is https://wolfwatch.site
 * 1.30.1: USGS catalog paints when it returns — not after solar and volcano feeds.
 * 1.30.2: Solar Now leads with Kp and the latest RTSW minute.
 * 1.30.3: Live GOES SUVI / CCOR frames and SWPC model stills on Solar.
 * 1.30.4: Solar Now is one desk — numbers left, frames and outlook right, no repeated gauges.
 * 1.30.5: Magneto ECDO test points — IERS pole, LOD, Chandler band. Not a flip time.
 * 1.30.6: Polar-motion track — two-year IERS path, last step, m/year drift.
 * 1.30.7: Polar motion has its own Solar tab.
 * 1.30.8: Pole desk credits Ethical Skeptic’s ECDO research.
 * 1.30.9: Exit full sits top-left in 3D so it no longer covers the toggle strip.
 * 1.31.0: EQ notices open that event. A focused quake no longer snaps back to the world view.
 * 1.31.1: Map catalog no longer waits on solar imagery. Regional catalogs cache for 3 minutes.
 * 1.31.2: Refresh is a labeled control on the header, the map dock, and the phone map.
 * 1.31.3: Section tabs collapse to the current choice, with the same Open / Close.
 * 1.31.4: First screen is one header line. Desk rail stays closed until Desks.
 * 1.31.5: Live pulse sits in the header gap. The map starts on the next line.
 * 1.31.6: Full screen drops the header. Home frame includes South Sandwich / Drake.
 * 1.31.7: View menu drops under the title. Pulse no longer runs into the X link.
 * 1.31.8: The view control is a dropdown. Current choice, chevron, menu.
 * 1.31.9: Live Map and Pulse menus paint over the map, not under it.
 * 1.32.0: Pulse leaves the header. It lives at the top of the map sidebar.
 * 1.32.1: Pulse is a scrolling tape. Toggles filter it. Majors always show.
 * 1.32.2: Tape quakes are M5+ or M4+ on a monitored node. Quiet lines stay off.
 * 1.32.3: Pulse sits in its own row. It no longer covers the 3D globe.
 * 1.32.4: Solar-wind tape line is labeled RTSW, with the spacecraft when known.
 * 1.32.5: Each tape line leads with a mark — fracture, volcano, sun, or wind.
 * 1.32.6: Volcano tape lines are notices from the last 7 days, newest first.
 * 1.32.7: A new agency RED / WARNING eruption raises a notice.
 * 1.32.8: OS notices follow the Pulse tape, with a switch for quakes, solar, and volcanoes.
 * 1.33.0: Sunspot desk shows Hale class and whether the region faces Earth.
 * 1.34.0: Flare window on the GOES 7-day record. Solar is the front door.
 * 1.34.1: Mode details drop over the map instead of stretching the header.
 * 1.34.2: The view menu is a fixed dropdown, so the map cannot cover it.
 * 1.35.0: Solar opens as a dashboard. The chart and the pictures sit under Closer look.
 * 1.35.1: Kp, X-ray, wind, and Bz are one chain from the Sun to the ground.
 * 1.36.0: A flare chance of 50% or more goes on Pulse and notifies. The fit learns from catalogued flares placed on the X-ray chart.
 * 1.37.0: The flare chance also uses the last 10 years of the NOAA GOES flare report.
 * 1.37.1: Sunspot desk uses the live visible-light Sun, with each region labeled.
 * 1.37.2: Active-region numbers on the Sun are larger.
 * 1.37.3: Sunspots are dots on the disk. The list shows each region and NOAA’s C, M, and X chance.
 * 1.37.4: Each sunspot and its list row share a number, so the disk can be read.
 * 1.38.0: Sunspot desk opens full screen. Closer look sits under the flare chance so the desk fits.
 * 1.39.0: Each flare this week is mapped on the X-ray chart, with a harmonic read and a DONKI source when one exists.
 * 1.39.1: Phone layout keeps the Sun beside the region list, and the header no longer covers the clock.
 * 1.39.2: Great Sitkin’s board opens the live AVO page. A Watch that is still erupting says so.
 * 1.39.3: Full-screen sunspot list scrolls on its own. The disk stays on screen.
 * 1.39.4: The Sun sticks to the top while the region list scrolls.
 * 1.39.5: Limb numbers stay on the disk. Hovering one no longer jumps the page.
 * 1.39.6: The sunspot desk sizes itself to the space it is in, on a phone or a wide screen.
 * 1.39.7: Full screen is a named grid. The disk, the detail, and the region list each have their own area.
 * 1.39.8: Region rows and the closer-look columns use subgrid, so they share the parent tracks.
 * 1.39.9: The side column is a nested grid, and the status chain sizes to its own cell.
 * 1.39.10: The region card shows spots, area, flares already seen, and class change. It no longer repeats the list line.
 * 1.39.11: Full screen nesting is finished. The Sun is the outer track. Detail and the list are a grid inside the side track.
 * 1.39.12: Container queries are named. The solar page is measured by the shell around it, so the two-column layout can actually run.
 * 1.39.13: Region numbers run left to right across the Sun, and each number stays on its own spot.
 * 1.39.14: Number 1 is the region about to leave the western limb. Numbers increase back toward the east.
 * 1.39.15: Spots use their NOAA AR number. The side panel still opens that region’s detail.
 * 1.39.16: AR chips stay readable. On a small Sun only the selected number is drawn; the full disk shows every AR.
 * 1.39.17: The AR chip sits on the NOAA spot. The Sun image is no longer zoomed out from under it.
 * 1.39.18: Far-side flare watch. Says which cameras see past the limb, and that the returning side is currently unseen.
 * 1.39.19: A returning region keeps its Carrington place when NOAA renumbers it. Coronal-hole recurrence is the 27-day wind, not a surviving number.
 * 1.39.20: Carrington strip shows which longitudes face Earth. Hinode is not the full-disk polarity map; HMI is.
 * 1.39.21: HMI magnetogram reads toward, away, or mixed at each NOAA point.
 * 1.39.22: Carrington track marks the next 3 days onto the east limb, and any place in the file that is due there.
 * 1.39.23: Solar extras sit beside each other under the regions, not stacked on the right. The map opens on the world, not Antarctica.
 * 1.39.24: Pulse quakes lead with EQ-M4.6 instead of a fracture mark.
 * 1.39.25: Pulse quakes use a seismograph trace in front of the magnitude.
 * 1.39.26: An AR's flare total is every NOAA day under that number, not today's zero.
 * 1.39.27: Flare log uses the event file, where the region is assigned after the class is known.
 * 1.39.28: On a phone, full-screen sunspots keep the disk. Region detail opens only when asked.
 * 1.39.29: An M flare in progress, the region being watched, and an L1 current-sheet or electron rise.
 * 1.39.30: Solar page has a shareable day and week sheet. Counts are the loaded catalog, not a forecast.
 * 1.39.31: Share sends the day and week text, not the site link. The text is that minute.
 * 1.39.32: The shared brief is one paragraph. Line breaks were showing up as %0A.
 * 1.39.33: X, WhatsApp, and Telegram open with the brief already written.
 * 1.39.34: Day and week are UTC dates, 0000–2359, not a rolling 24 hours. An open day says so.
 * 1.39.35: A volcano line is a notice issued in that UTC window, not the standing watch list.
 * 1.39.36: The week no longer carries the X-ray chart note. Volcano lines are orange/red now, or a shift up or down.
 * 1.39.37: Day and week use the same rows: Quakes, Largest, Nodes, Solar, Volcano, Timing.
 * 1.39.38: Day is the past 24 hours and week is the past 7 days, so 0000 does not wipe a busy day.
 * 1.39.39: Flare detail states the chart period and drops the claim that a chance model was trained.
 * 1.39.40: Day and week share controls stack on a phone. Flare detail uses the same rows.
 * 1.39.41: Solar row is the highest catalogued flare in the window, and every AR that produced an M or X.
 * 1.39.42: Week solar says when Kp peaked, the G-scale, and how many 3-hour blocks reached storm.
 * 1.39.43: The week stands alone: M6+ count, node counts, M and X totals, Earth-directed CMEs, and the full seven days of volcano shifts.
 * 1.39.44: A missing script after a deploy reloads the page once. Asset errors are no longer cached for a year.
 * 1.39.45: A failed script reloads into plain language, and a bad script response is not kept.
 * 1.39.46: Week flares come from the GOES event list, so an M-class flare is not dropped while DONKI is late.
 * 1.39.47: CCOR-1 frame list can be stepped, which is how a CME shows in the coronagraph.
 * 1.39.48: SUVI 131 and CCOR sit on the solar desk. An Earth-facing M or X is called a disk launch.
 * 1.39.49: GONG field lines on the solar desk. Open lines leave with the wind. Closed lines can erupt.
 * 1.39.50: SUVI and CCOR fill their columns. The films start when the X-ray flux is rising or already at M.
 * 1.39.51: Each active region shows the flares NOAA has logged, not a zero next-day chance.
 * 1.39.52: Solar has its own Pulse. X-ray, wind, regions, and recent flares stay on it.
 * 1.39.53: AIA 171 coronal-loop frames sit on the solar desk and step with a flare.
 * 1.39.54: NOAA active-region numbers sit on the AIA 171 disk.
 * 1.39.55: Field lines lead with the plot. The color key sits beside it.
 * 1.39.56: Active-region marks follow the Sun's rotation, so they sit on the spots in each frame.
 * 1.39.57: The solar Pulse says the X-ray repeat is the last 90 minutes, not a forecast.
 * 1.39.58: A blank NOAA spot count or area stays blank. It is not shown as zero.
 * 1.39.59: Day and week briefs count M/X from the GOES flare list, not the slower edited-events file.
 * 1.39.60: Nodes are watched boxes only, with the count and the largest magnitude. Day Kp uses the same peak line as the week.
 * 1.39.61: Solar now shows an activity cluster: M/X in 7 days, new region numbers, and whether the daily X-ray peak is rising. It does not claim a Rossby wave.
 * 1.39.62: NOAA active-region numbers sit on the SUVI 131 disk, on that image's own limb scale.
 * 1.39.63: The AIA 171 film and the sunspot list sit side by side at the top of the solar desk.
 * 1.39.64: Kamchatka–Kurils stops at 169°E, so Attu is not that node. Japan stops at Cape Nosappu, so the Kurils are not Japan.
 * 1.39.65: A focused node corridor stays focused. A second click opens that node's board instead of returning to the world view.
 * 1.39.66: The flare chance names the most flare-prone region on the disk, and any others whose magnetic class is growing.
 * 1.39.67: The GOES X-ray chart sits with the disk and the region list. The activity cluster names every new region. The broken field-line plot is gone, and the lower solar desks are folders.
 * 1.39.68: The solar desk opens on the numbers, the disk, the regions, and the flux chart. SUVI and CCOR, and the lower desks, open as folders.
 * 1.39.69: The sunspot panel is the Earth-facing disk. Limb regions are not labelled as aimed at Earth.
 * 1.39.70: Wilber 3 SAC files drop into the waveform desk. Nearest verticals, raw counts, same three bands.
 * 1.39.71: A Wilber SAC file is read from 20 seconds before its P marker, not from the origin.
 * 1.39.72: Wilber station names come from the file name. The trace opens on an estimated P when the header has none, and the desk uses the full page.
 * 1.39.73: The Rhythm waveform desk lists the M4.5+ quakes in the current window so one can be selected there.
 * 1.39.74: M5+ quakes stay on that list. A busy run of M4.5s no longer pushes them off.
 * 1.39.75: A blank Wilber location code keeps the network, so IM.NV31..BHZ is not shown as an unnamed station.
 * 1.39.76: Rhythm can map the USGS catalog around the selected quake: epicenters, depth, and whether the points line up.
 * 1.39.77: The swarm map replays the sequence, and says whether it burst, split into two knots, or the newest events left the patch.
 * 1.39.78: A last-day scan lists dense patches. A day later it only counts whether that patch grew. That count is not a forecast.
 * 1.39.79: The swarm map expands to the screen and minimises back into the folder. The write-up sits behind the picture.
 * 1.39.80: Expand is one switch. The full view is a grid: satellite map on the wide side, depth on the narrow side.
 * 1.39.81: The expanded swarm sits above the header, with Minimise in view. The depth caption is no longer stretched.
 * 1.39.82: Desktop header is five named tabs. Solar, Live Map, Rhythm, Charts, About. Not a menu.
 * 1.39.83: Live map keeps an Earthquake swarm marker when the magnitude floor hides the small quakes. Search and analyse opens the Rhythm desk.
 * 1.39.84: A mapped sequence says if the count is falling, holding, or rising, and a next-day range if that pace continues.
 * 1.39.85: A swarm stays whole from its first event. It leaves the list only after a week with nothing in the patch.
 * 1.39.86: The top bar is shorter. Solar views are one line, not a second header.
 * 1.39.87: The Timing strip no longer opens on Solar or Rhythm.
 * 1.39.88: An unchanged magnetic class says the date that class started.
 * 1.39.89: Western limb kept to W100 so a region rotating off still shows.
 * 1.39.90: Standing volcano levels (Campi Flegrei, Etna, Stromboli) no longer show a poll age on Pulse.
 * 1.39.91: Pulse volcano lines are name and level only. Notice age was when the bulletin was issued, not when the level changed.
 */
export const APP_VERSION = "1.39.91";



function normalizeOrigin(raw: string): string {
  let s = (raw || "").trim();
  if (!s) return "";
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  return s.replace(/\/$/, "");
}

/**
 * Origin used for og:url / twitter:image / canonical.
 * Prefer explicit VITE_SITE_URL (local override), else the public production host.
 */
export function getSiteOrigin(): string {
  try {
    const vite = (import.meta as ImportMeta & { env?: Record<string, string> })
      .env?.VITE_SITE_URL;
    const n = normalizeOrigin(vite || "");
    if (n) return n;
  } catch {
    /* SSR / edge */
  }
  if (typeof process !== "undefined") {
    const n = normalizeOrigin(process.env.VITE_SITE_URL || process.env.SITE_URL || "");
    if (n) return n;
  }
  return PRODUCTION_ORIGIN;
}

export function resolveShareOrigin(): string {
  // Prefer the host the user is on so preview + prod deep-links hydrate same-origin.
  // Localhost still uses production so shared links open the public app.
  try {
    if (typeof window !== "undefined" && window.location?.origin) {
      const h = window.location.hostname;
      if (h && h !== "localhost" && h !== "127.0.0.1") {
        return window.location.origin.replace(/\/$/, "");
      }
    }
  } catch {
    /* SSR */
  }
  return getSiteOrigin();
}

export const SITE = {
  name: "Sun Earth Sentinel",
  shortName: "Sun Earth Sentinel",
  description:
    "Free Sun Earth observatory: live earthquakes, volcano watches, space weather, timing patterns, and sky context. By SunWolf (@Sunwolf77).",
  twitter: "@Sunwolf77",
  twitterCreator: "@Sunwolf77",
  ogImagePath: "/og.png",
  /** Bump when og.png or branding changes — forces X image CDN re-fetch */
  ogImageVersion: "11",
  sharePath: "/share.html",
  themeColor: "#070b12",
  slug: "sun-earth-sentinel",
};

/** Known X (Twitter) profiles credited in-app — open in new tab. */
export const X_PROFILES = {
  sunwolf: {
    name: "SunWolf",
    handle: "Sunwolf77",
    url: "https://x.com/Sunwolf77",
    role: "Primary technical lineage · Sun Earth Sentinel · WolfWatch",
    /**
     * Self-hosted copy of X profile image (permission granted by SunWolf).
     * Source: pbs.twimg.com/profile_images/1928027843285635074/…
     * Refresh: re-download when the X avatar changes.
     */
    avatarSrc: "/brand/sunwolf-x.jpg",
    avatarRemote:
      "https://pbs.twimg.com/profile_images/1928027843285635074/KJIylhSA_400x400.jpg",
  },
  sheppard: {
    name: "Paul Sheppard",
    handle: "PaulSheppard_CO",
    url: "https://x.com/PaulSheppard_CO",
    role: "SUPT & resonance probe",
    avatarSrc: undefined as string | undefined,
    avatarRemote: undefined as string | undefined,
  },
  dutchsinse: {
    name: "Dutchsinse",
    handle: "RealDutchsinse",
    url: "https://x.com/RealDutchsinse",
    role: "Public seismic globe — limited credit (inspiration only)",
    avatarSrc: undefined as string | undefined,
    avatarRemote: undefined as string | undefined,
  },
  cordaro: {
    name: "Richard Cordaro",
    handle: "rrichcord",
    url: "https://x.com/rrichcord",
    role: "Magneto · INTERMAGNET processing (drmagneto public tool)",
    avatarSrc: undefined as string | undefined,
    avatarRemote: undefined as string | undefined,
  },
  ethicalskeptic: {
    name: "The Ethical Skeptic",
    handle: "EthicalSkeptic",
    url: "https://x.com/EthicalSkeptic",
    role: "ECDO research · Exothermic Core-Mantle Decoupling",
    avatarSrc: undefined as string | undefined,
    avatarRemote: undefined as string | undefined,
  },
} as const;

export type XProfileId = keyof typeof X_PROFILES;

export function xProfileUrl(handle: string): string {
  const h = handle.replace(/^@/, "");
  return `https://x.com/${encodeURIComponent(h)}`;
}

export function ogImageUrl(origin = getSiteOrigin()): string {
  return `${origin}${SITE.ogImagePath}?v=${SITE.ogImageVersion}`;
}

export function absoluteUrl(path = "/", origin = getSiteOrigin()): string {
  const p = path.startsWith("/") ? path : `/${path}`;
  return `${origin}${p}`;
}

export function shareCardUrl(origin = getSiteOrigin()): string {
  return `${origin}${SITE.sharePath}`;
}

/** Checklist for debugging X card scrapes (human + About panel). */
export function xCardDebugReport(origin = getSiteOrigin()) {
  return {
    origin,
    pageUrl: absoluteUrl(`/?v=${SITE.ogImageVersion}`, origin),
    shareUrl: shareCardUrl(origin),
    imageUrl: ogImageUrl(origin),
    card: "summary_large_image",
    notes: [
      "X caches cards per exact URL — old tweets keep old scrapes forever.",
      `Post a NEW tweet with https://wolfwatch.site/?v=${SITE.ogImageVersion} to force re-scrape.`,
      "SSR head tags use PRODUCTION_ORIGIN so Twitterbot sees the right host (no JS).",
      "og.png must be image/png on this host — not HTML.",
      "Always share https:// links.",
    ],
  };
}
