// Browser client for Nominatim (place names) and Overpass (what is mapped
// there). Mirrors internal/osm in the Go CLI.
import type { Selector } from "./presets";

export type BBox = { south: number; west: number; north: number; east: number };
export type Place = { name: string; osmType: string; osmId: number; kind: string; lat: number; lon: number; bbox: BBox };
export type Scope = { areaId: number } | { bbox: BBox } | { around: { lat: number; lon: number; meters: number } };

export type Element = {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
};

const NOMINATIM = "https://nominatim.openstreetmap.org";
// The main Overpass server first, then a public mirror for when it is busy.
export const OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter"];

export class SearchError extends Error {
  constructor(
    message: string,
    readonly kind: "no-place" | "busy" | "timeout" | "network" | "too-big",
  ) {
    super(message);
  }
}

export function areaId(p: Pick<Place, "osmType" | "osmId">): number {
  if (p.osmType === "relation") return 3600000000 + p.osmId;
  if (p.osmType === "way") return 2400000000 + p.osmId;
  return 0;
}

// How far around a place mapped as a single point to search. Nominatim gives
// such places a generous made-up box (±0.16° for a city, which turns
// "Lalitpur" into half of Kathmandu too). Same table as internal/osm.
const pointRadius: Record<string, number> = {
  city: 7000, town: 3500,
  village: 1500, suburb: 1500, quarter: 1500, borough: 1500,
  neighbourhood: 700, hamlet: 700, locality: 700, isolated_dwelling: 700,
};

/** The admin area if there is one, else a circle around a town or suburb
 * mapped as a point, else the bounding box. */
export function scopeFor(p: Place): Scope {
  const id = areaId(p);
  if (id) return { areaId: id };
  const r = pointRadius[p.kind];
  if (r) return { around: { lat: p.lat, lon: p.lon, meters: r } };
  return { bbox: p.bbox };
}

/** The box a scope covers, for framing the map and size checks. */
export function scopeBox(p: Place): BBox {
  const r = pointRadius[p.kind];
  if (areaId(p) || !r) return p.bbox;
  const dLat = r / 111_320;
  const dLon = r / (111_320 * Math.cos((p.lat * Math.PI) / 180));
  return { south: p.lat - dLat, north: p.lat + dLat, west: p.lon - dLon, east: p.lon + dLon };
}

const coord = (n: number) => n.toFixed(6);

function scopeFilter(s: Scope): string {
  if ("around" in s) return `(around:${s.around.meters},${coord(s.around.lat)},${coord(s.around.lon)})`;
  if ("bbox" in s) return `(${coord(s.bbox.south)},${coord(s.bbox.west)},${coord(s.bbox.north)},${coord(s.bbox.east)})`;
  return "(area.a)";
}

const quote = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
const regexEscape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function tagFilter(s: Selector): string {
  if (s.values.length === 0) return `[${quote(s.key)}]`;
  if (s.values.length === 1) return `[${quote(s.key)}=${quote(s.values[0])}]`;
  return `[${quote(s.key)}~${quote(`^(${s.values.map(regexEscape).join("|")})$`)}]`;
}

/** The same Overpass QL the Go CLI writes, byte for byte. */
export function buildQuery(sels: Selector[], scope: Scope, timeout = 60): string {
  let q = `[out:json][timeout:${timeout}];\n`;
  if ("areaId" in scope) q += `area(${scope.areaId})->.a;\n`;
  q += "(\n";
  const f = scopeFilter(scope);
  for (const s of sels) q += `  nwr${tagFilter(s)}${f};\n`;
  return q + ");\nout center tags;\n";
}

// Answers are kept for the session: the public servers are free, and the
// same search twice should not cost them anything.
const cache = new Map<string, Promise<unknown>>();

async function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit) return hit as Promise<T>;
  const p = load();
  cache.set(key, p);
  p.catch(() => cache.delete(key));
  return p;
}

type NominatimResult = {
  display_name: string;
  osm_type: string;
  osm_id: number;
  type?: string;
  lat: string;
  lon: string;
  boundingbox: [string, string, string, string];
};

export function parsePlace(r: NominatimResult): Place {
  const [s, n, w, e] = r.boundingbox.map(Number);
  return {
    name: r.display_name,
    osmType: r.osm_type,
    osmId: r.osm_id,
    kind: r.type ?? "",
    lat: Number(r.lat),
    lon: Number(r.lon),
    bbox: { south: s, north: n, west: w, east: e },
  };
}

/** Looks up a place. Called once per search, never per keystroke, as the
 * Nominatim usage policy asks. */
export function geocode(query: string, signal?: AbortSignal): Promise<Place> {
  const q = query.trim();
  return cached(`geo:${q.toLowerCase()}`, async () => {
    const url = `${NOMINATIM}/search?${new URLSearchParams({ q, format: "jsonv2", limit: "1", "accept-language": "en" })}`;
    let res: Response;
    try {
      res = await fetch(url, { signal, headers: { Accept: "application/json" } });
    } catch (e) {
      if (signal?.aborted) throw e;
      throw new SearchError("Couldn't reach the place search. Check your connection.", "network");
    }
    if (res.status === 429) throw new SearchError("The place search is busy. Try again in a minute.", "busy");
    if (!res.ok) throw new SearchError(`The place search answered ${res.status}.`, "network");
    const results: NominatimResult[] = await res.json();
    if (!results.length) throw new SearchError(`No place called “${q}” on OpenStreetMap.`, "no-place");
    return parsePlace(results[0]);
  });
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      reject(signal.reason);
    });
  });

/** Runs Overpass QL, retrying busy servers and falling back to the mirror. */
export function overpass(ql: string, signal?: AbortSignal): Promise<Element[]> {
  return cached(`op:${ql}`, async () => {
    let last: SearchError = new SearchError("The map servers are busy right now. Try again in a minute.", "busy");
    for (let attempt = 0; attempt < 4; attempt++) {
      const endpoint = OVERPASS[attempt % OVERPASS.length];
      if (attempt >= OVERPASS.length) await sleep(3000 * attempt, signal);
      let res: Response;
      try {
        res = await fetch(endpoint, {
          method: "POST",
          body: new URLSearchParams({ data: ql }),
          signal,
        });
      } catch (e) {
        if (signal?.aborted) throw e;
        last = new SearchError("Couldn't reach the map servers. Check your connection.", "network");
        continue;
      }
      if ([429, 502, 503, 504].includes(res.status)) continue;
      if (!res.ok) throw new SearchError(`The map server answered ${res.status}.`, "network");
      const body: { remark?: string; elements: Element[] } = await res.json();
      // Overpass reports a timeout as a 200 with a remark and partial data.
      if (body.remark?.includes("error")) {
        last = new SearchError("That search is too big for the map server. Try a smaller area.", "timeout");
        continue;
      }
      return body.elements;
    }
    throw last;
  });
}

/** Rough area of a bounding box in km², to refuse whole-continent searches. */
export function bboxKm2(b: BBox): number {
  const midLat = ((b.north + b.south) / 2) * (Math.PI / 180);
  return Math.abs(b.north - b.south) * 111 * Math.abs(b.east - b.west) * 111 * Math.cos(midLat);
}
