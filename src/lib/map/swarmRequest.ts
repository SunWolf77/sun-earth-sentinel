import { useObservatory } from "@/store/observatory";
import type { SwarmPin } from "@/lib/map/swarmPins";

let pending: SwarmPin | null = null;

/** Hand the sequence to the Rhythm desk, then open that tab. */
export function requestSwarmAnalyse(pin: SwarmPin) {
  pending = pin;
  const s = useObservatory.getState();
  s.pickEvent({
    id: pin.id,
    lat: pin.eventLat,
    lon: pin.eventLon,
    mag: pin.magMax,
    place: pin.place,
    depth: pin.depth,
    time: pin.time,
  });
  s.setTab("resonance");
  window.dispatchEvent(new CustomEvent("ww-swarm-analyse"));
}

export function takeSwarmRequest(): SwarmPin | null {
  const pin = pending;
  pending = null;
  return pin;
}
