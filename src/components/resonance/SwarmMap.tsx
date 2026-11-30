import { useEffect, useRef, useState } from "react";
import type { Map as LeafletMap, LayerGroup } from "leaflet";
import { BASEMAP_STYLES } from "@/lib/feeds/mapStyles";
import type { SwarmQuake } from "@/lib/seismology/swarmGeometry";

/**
 * Geographic swarm on the same Leaflet satellite tiles as the live map.
 * Bounds are fit once. Replay only adds dots.
 */
export function SwarmMap({
  points,
  until,
  t0,
  t1,
  className,
}: {
  points: SwarmQuake[];
  until: number | null;
  t0: number;
  t1: number;
  className?: string;
}) {
  const elRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const groupRef = useRef<LayerGroup | null>(null);
  const fitted = useRef(false);
  const [ready, setReady] = useState(0);

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    let cancelled = false;
    let map: LeafletMap | null = null;
    void import("leaflet").then((L) => {
      if (cancelled || !elRef.current) return;
      const style = BASEMAP_STYLES.satellite;
      map = L.map(elRef.current, { zoomControl: true, attributionControl: true, minZoom: 8 });
      L.tileLayer(style.url, {
        attribution: style.attribution,
        maxZoom: style.maxZoom ?? 18,
      }).addTo(map);
      groupRef.current = L.layerGroup().addTo(map);
      mapRef.current = map;
      fitted.current = false;
      window.setTimeout(() => map?.invalidateSize(), 60);
      setReady((n) => n + 1);
    });
    const ro = new ResizeObserver(() => mapRef.current?.invalidateSize());
    ro.observe(el);
    return () => {
      cancelled = true;
      ro.disconnect();
      mapRef.current?.remove();
      mapRef.current = null;
      groupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = groupRef.current;
    if (!map || !group || ready === 0) return;
    void import("leaflet").then((L) => {
      group.clearLayers();
      const visible = until == null ? points : points.filter((p) => p.time <= until);
      for (const p of visible) {
        const u = t1 > t0 ? (p.time - t0) / (t1 - t0) : 1;
        const big = p.mag != null && p.mag >= 4.5;
        L.circleMarker([p.lat, p.lon], {
          radius: big ? 8 : 5,
          color: big ? "#ffffff" : "transparent",
          weight: big ? 1.5 : 0,
          fillColor: `hsl(${28 + u * 40} 90% ${46 + u * 14}%)`,
          fillOpacity: 0.9,
        })
          .bindTooltip(
            `${p.mag != null ? `M${p.mag.toFixed(1)}` : "M–"} · ${p.depthKm.toFixed(1)} km`,
            { direction: "top", opacity: 0.9 },
          )
          .addTo(group);
      }
      if (!fitted.current && points.length > 1) {
        map.fitBounds(
          points.map((p) => [p.lat, p.lon] as [number, number]),
          { padding: [28, 28], maxZoom: 13, animate: false },
        );
        fitted.current = true;
      }
      map.invalidateSize();
    });
  }, [points, until, t0, t1, ready]);

  return (
    <div
      ref={elRef}
      className={className ?? "h-full min-h-[22rem] w-full overflow-hidden rounded-md"}
    />
  );
}