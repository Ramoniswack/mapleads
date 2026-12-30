"use client";

import { useEffect, useRef, useState } from "react";
import type { GeoJSONSource, Map as MapLibreMap, MapLayerMouseEvent, Popup } from "maplibre-gl";
import { LoaderCircle, ScanSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Lead } from "@/lib/leads";
import type { BBox } from "@/lib/osm";

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const styles = {
  light: "https://tiles.openfreemap.org/styles/positron",
  dark: "https://tiles.openfreemap.org/styles/dark",
};
const PRIMARY = { light: "#4f46e5", dark: "#818cf8" };

export type FitRequest = { key: number; bbox?: BBox };

type Props = {
  leads: Lead[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  fit: FitRequest;
  onSearchArea?: (bbox: BBox) => void;
  searching?: boolean;
  /** A short status shown over the map, e.g. while searching. */
  notice?: { text: string; busy?: boolean };
  className?: string;
};

function toGeoJSON(leads: Lead[]): GeoJSON.FeatureCollection<GeoJSON.Point> {
  return {
    type: "FeatureCollection",
    features: leads.map((l) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [l.lon, l.lat] },
      properties: { id: l.id, name: l.name, phone: !!l.phone },
    })),
  };
}

/** Bounds around where the places are, ignoring the few outliers that would
 * otherwise zoom a whole city out to fit one farmhouse café. */
export function frameFor(pts: { lat: number; lon: number }[]): [number, number, number, number] {
  const lats = pts.map((p) => p.lat).sort((a, b) => a - b);
  const lons = pts.map((p) => p.lon).sort((a, b) => a - b);
  const cut = pts.length >= 25 ? Math.floor(pts.length * 0.02) : 0;
  const hi = pts.length - 1 - cut;
  return [lons[cut], lats[cut], lons[hi], lats[hi]];
}

const darkQuery = () => window.matchMedia("(prefers-color-scheme: dark)");

export function MapView({ leads, selectedId, onSelect, fit, onSearchArea, searching, notice, className = "" }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [ready, setReady] = useState(false);
  const [moved, setMoved] = useState(false);
  // The last frame asked for, reapplied when a hidden map (the phone Map
  // tab) becomes visible: fitting a zero-size map does nothing useful.
  const lastFrame = useRef<[number, number, number, number] | null>(null);
  // The latest props, for handlers registered once when the map is created.
  const latest = useRef({ leads, selectedId, onSelect });
  useEffect(() => {
    latest.current = { leads, selectedId, onSelect };
  });

  // Create the map once.
  useEffect(() => {
    let map: MapLibreMap | undefined;
    let popup: Popup | undefined;
    let cancelled = false;
    (async () => {
      const ml = await import("maplibre-gl");
      if (cancelled || !container.current) return;
      ml.setWorkerUrl(`${base}/maplibre-gl-worker.js`);
      const scheme = () => (darkQuery().matches ? "dark" : "light");
      map = new ml.Map({
        container: container.current,
        style: styles[scheme()],
        center: [40, 25],
        zoom: 1.4,
        attributionControl: { compact: true },
        dragRotate: false,
        pitchWithRotate: false,
      });
      map.touchZoomRotate.disableRotation();
      map.addControl(new ml.NavigationControl({ showCompass: false }), "bottom-right");
      map.addControl(new ml.GeolocateControl({ positionOptions: { enableHighAccuracy: false } }), "bottom-right");
      mapRef.current = map;
      popup = new ml.Popup({ closeButton: false, closeOnClick: false, offset: 10, className: "lead-tip" });

      const addLayers = () => {
        const m = map!;
        const s = scheme();
        if (!m.getSource("leads")) {
          m.addSource("leads", { type: "geojson", data: toGeoJSON(latest.current.leads) });
        }
        const stroke = s === "dark" ? "#0e111a" : "#ffffff";
        m.addLayer({
          id: "leads",
          type: "circle",
          source: "leads",
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 8, 3, 13, 5, 17, 8],
            "circle-color": ["case", ["get", "phone"], "#10b981", s === "dark" ? "#94a3b8" : "#64748b"],
            "circle-stroke-color": stroke,
            "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 8, 0.5, 14, 1.5],
            "circle-opacity": 0.92,
          },
        });
        m.addLayer({
          id: "selected",
          type: "circle",
          source: "leads",
          filter: ["==", ["get", "id"], latest.current.selectedId ?? ""],
          paint: {
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 8, 7, 17, 12],
            "circle-color": PRIMARY[s],
            "circle-stroke-color": stroke,
            "circle-stroke-width": 3,
          },
        });
      };
      map.on("style.load", addLayers);

      // Dots are small, fingers aren't: pick the nearest dot within 10 px.
      map.on("click", (e) => {
        const m = map!;
        if (!m.getLayer("leads")) return;
        const { x, y } = e.point;
        const hits = m.queryRenderedFeatures(
          [
            [x - 10, y - 10],
            [x + 10, y + 10],
          ],
          { layers: ["leads"] },
        );
        let best: { id: string; d: number } | undefined;
        for (const f of hits) {
          if (f.geometry.type !== "Point") continue;
          const p = m.project(f.geometry.coordinates as [number, number]);
          const d = (p.x - x) ** 2 + (p.y - y) ** 2;
          if (!best || d < best.d) best = { id: String(f.properties?.id), d };
        }
        if (best) latest.current.onSelect(best.id);
      });
      map.on("mouseenter", "leads", (e: MapLayerMouseEvent) => {
        map!.getCanvas().style.cursor = "pointer";
        const f = e.features?.[0];
        if (f && f.geometry.type === "Point" && window.matchMedia("(hover: hover)").matches) {
          popup!
            .setLngLat(f.geometry.coordinates as [number, number])
            .setText(String(f.properties?.name ?? ""))
            .addTo(map!);
        }
      });
      map.on("mouseleave", "leads", () => {
        map!.getCanvas().style.cursor = "";
        popup!.remove();
      });
      // Only a person dragging or zooming offers "Search this area"; fits,
      // eases and resizes the app does itself don't.
      map.on("dragend", () => setMoved(true));
      map.on("zoomend", (e) => {
        if ("originalEvent" in e && e.originalEvent) setMoved(true);
      });
      map.once("load", () => {
        // The compact attribution starts expanded across the bottom; fold it
        // to its (i) button until someone asks.
        container.current?.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
        setReady(true);
      });

      let wasHidden = container.current.clientHeight === 0;
      const ro = new ResizeObserver(() => {
        const el = container.current;
        if (!el || !map) return;
        const hidden = el.clientHeight === 0 || el.clientWidth === 0;
        if (wasHidden && !hidden) {
          map.resize();
          if (lastFrame.current) map.fitBounds(lastFrame.current, { padding: 48, maxZoom: 15, duration: 0 });
        }
        wasHidden = hidden;
      });
      ro.observe(container.current);
      map.once("remove", () => ro.disconnect());

      const mq = darkQuery();
      const onScheme = () => map!.setStyle(styles[scheme()]);
      mq.addEventListener("change", onScheme);
      map.once("remove", () => mq.removeEventListener("change", onScheme));
    })();
    return () => {
      cancelled = true;
      popup?.remove();
      map?.remove();
      mapRef.current = null;
    };
  }, []);

  // Keep the points in step with the list.
  useEffect(() => {
    const src = mapRef.current?.getSource("leads") as GeoJSONSource | undefined;
    src?.setData(toGeoJSON(leads));
  }, [leads, ready]);

  // Highlight and bring the selected place into view.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !map.getLayer("selected")) return;
    map.setFilter("selected", ["==", ["get", "id"], selectedId ?? ""]);
    const l = selectedId ? latest.current.leads.find((x) => x.id === selectedId) : undefined;
    if (!l) return;
    const inView = map.getBounds().contains([l.lon, l.lat]);
    if (!inView || map.getZoom() < 14) {
      map.easeTo({ center: [l.lon, l.lat], zoom: Math.max(map.getZoom(), 15), duration: 600 });
    }
  }, [selectedId, ready]);

  // Frame a new set of results.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || fit.key === 0) return;
    const pts = latest.current.leads;
    let b = fit.bbox ? ([fit.bbox.west, fit.bbox.south, fit.bbox.east, fit.bbox.north] as [number, number, number, number]) : undefined;
    if (pts.length) b = frameFor(pts);
    if (b) {
      lastFrame.current = b;
      // A hidden map has no size to fit into; the resize observer frames it
      // when it is shown.
      const el = container.current;
      if (el && el.clientWidth > 0 && el.clientHeight > 0) {
        map.fitBounds(b, { padding: 48, maxZoom: 15, duration: 800 });
      }
    }
    // Not a user move: the "search this area" button stays hidden.
    const t = setTimeout(() => setMoved(false), 900);
    return () => clearTimeout(t);
  }, [fit, ready]);

  const searchArea = () => {
    const map = mapRef.current;
    if (!map || !onSearchArea) return;
    const b = map.getBounds();
    setMoved(false);
    onSearchArea({ south: b.getSouth(), west: b.getWest(), north: b.getNorth(), east: b.getEast() });
  };

  return (
    <div className={`relative ${className}`}>
      {/* maplibre-gl.css makes the container position: relative (unlayered,
          so it beats Tailwind's absolute); size it by height instead. */}
      <div ref={container} className="h-full w-full" />
      {onSearchArea && moved && !searching && (
        <Button
          onClick={searchArea}
          variant="outline"
          className="absolute top-3 left-1/2 z-10 h-9 -translate-x-1/2 rounded-full bg-card px-4 shadow-md"
        >
          <ScanSearch />
          Search this area
        </Button>
      )}
      {notice && !(onSearchArea && moved && !searching) && (
        <div
          role="status"
          className="absolute top-3 left-1/2 z-10 flex max-w-[calc(100%-24px)] -translate-x-1/2 items-center gap-2 rounded-full border bg-card px-4 py-2 text-sm shadow-md"
        >
          {notice.busy && <LoaderCircle className="size-4 shrink-0 animate-spin text-muted-foreground" />}
          <span className="truncate">{notice.text}</span>
        </div>
      )}
      {leads.length > 0 && (
        <div className="pointer-events-none absolute bottom-3 left-3 z-10 flex gap-3 rounded-full border bg-card/90 px-3 py-1.5 text-xs text-muted-foreground shadow-sm backdrop-blur">
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-emerald-500" /> has phone
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-slate-500 dark:bg-slate-400" /> no phone
          </span>
        </div>
      )}
    </div>
  );
}
