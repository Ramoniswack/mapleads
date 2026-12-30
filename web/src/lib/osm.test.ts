import { afterEach, describe, expect, it, vi } from "vitest";
import cases from "../../../testdata/queries.json";
import { areaId, bboxKm2, buildQuery, geocode, overpass, parsePlace, photonToSuggestion, scopeBox, scopeFor, type Scope } from "./osm";

describe("buildQuery", () => {
  // Shared with internal/osm/queries_test.go.
  it.each(cases)("$name matches the Go CLI", (c) => {
    expect(buildQuery(c.selectors, c.scope as Scope, c.timeout)).toBe(c.want);
  });
});

describe("places", () => {
  it("derives Overpass areas like the CLI", () => {
    expect(areaId({ osmType: "relation", osmId: 42 })).toBe(3600000042);
    expect(areaId({ osmType: "way", osmId: 42 })).toBe(2400000042);
    expect(areaId({ osmType: "node", osmId: 42 })).toBe(0);
  });

  it("falls back to the bounding box for a node", () => {
    const p = parsePlace({
      display_name: "Somewhere",
      osm_type: "node",
      osm_id: 1,
      lat: "28.2",
      lon: "83.9",
      boundingbox: ["28.1", "28.3", "83.8", "84.0"],
    });
    expect(scopeFor(p)).toEqual({ bbox: { south: 28.1, north: 28.3, west: 83.8, east: 84 } });
  });

  it("searches a circle around a city mapped as a point", () => {
    const p = parsePlace({
      display_name: "Lalitpur",
      osm_type: "node",
      osm_id: 723880699,
      type: "city",
      lat: "27.67",
      lon: "85.32",
      boundingbox: ["27.5", "27.8", "85.1", "85.4"],
    });
    expect(scopeFor(p)).toEqual({ around: { lat: 27.67, lon: 85.32, meters: 7000 } });
    const box = scopeBox(p);
    expect(box.north - box.south).toBeCloseTo(0.126, 2);
  });

  it("measures areas roughly", () => {
    const km2 = bboxKm2({ south: 28.15, west: 83.9, north: 28.25, east: 84.0 });
    expect(km2).toBeGreaterThan(100);
    expect(km2).toBeLessThan(130);
  });
});

describe("network", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("geocodes and reports a missing place", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      const q = new URL(url).searchParams.get("q");
      const body =
        q === "Pokhara"
          ? [{ display_name: "Pokhara, Nepal", osm_type: "relation", osm_id: 4583155, lat: "28.2", lon: "83.98", boundingbox: ["28.05", "28.35", "83.85", "84.15"] }]
          : [];
      return new Response(JSON.stringify(body));
    });
    vi.stubGlobal("fetch", fetchMock);
    const p = await geocode("Pokhara");
    expect(areaId(p)).toBe(3604583155);
    await expect(geocode("Nowhereville")).rejects.toMatchObject({ kind: "no-place" });
    await geocode("pokhara "); // cached, case and spaces ignored
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("moves to the mirror when the main server is busy", async () => {
    const hosts: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        hosts.push(new URL(url).host);
        if (hosts.length === 1) return new Response("busy", { status: 429 });
        return new Response(JSON.stringify({ elements: [{ type: "node", id: 1, lat: 1, lon: 2, tags: { name: "A" } }] }));
      }),
    );
    const els = await overpass("busy-test");
    expect(els).toHaveLength(1);
    expect(hosts).toEqual(["overpass-api.de", "overpass.private.coffee"]);
  });

  it("treats a timeout remark as an error, not partial results", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ remark: "runtime error: Query timed out", elements: [] }))),
    );
    vi.useFakeTimers();
    const p = overpass("timeout-test");
    const assertion = expect(p).rejects.toMatchObject({ kind: "timeout" });
    await vi.runAllTimersAsync();
    await assertion;
    vi.useRealTimers();
  });
});

describe("place suggestions", () => {
  const feature = (osm_value: string, name: string, extra = {}) => ({
    geometry: { coordinates: [83.99, 28.21] as [number, number] },
    properties: { osm_type: "R" as const, osm_id: 6104486, osm_value, name, county: "Kaski", country: "Nepal", ...extra },
  });

  it("turn Photon features into places the search can use", () => {
    const s = photonToSuggestion(feature("city", "Pokhara", { extent: [83.79, 28.34, 84.14, 28.07] }))!;
    expect(s.title).toBe("Pokhara");
    expect(s.detail).toBe("Kaski, Nepal");
    expect(s.place).toMatchObject({ osmType: "relation", osmId: 6104486, kind: "city", name: "Pokhara, Kaski, Nepal" });
    expect(s.place.bbox).toEqual({ west: 83.79, north: 28.34, east: 84.14, south: 28.07 });
    expect(scopeFor(s.place)).toEqual({ areaId: 3606104486 });
  });

  it("search a circle around places mapped as a point", () => {
    const s = photonToSuggestion({ ...feature("suburb", "Thamel"), properties: { ...feature("suburb", "Thamel").properties, osm_type: "N" } })!;
    expect(scopeFor(s.place)).toEqual({ around: { lat: 28.21, lon: 83.99, meters: 1500 } });
  });

  it("leave out names in other scripts", () => {
    const s = photonToSuggestion(feature("town", "Pokhvistnevo", { county: "городской округ Похвистнево", state: "Samara Oblast", country: "Russia" }))!;
    expect(s.detail).toBe("Samara Oblast, Russia");
  });

  it("skip features with no name", () => {
    expect(photonToSuggestion(feature("city", ""))).toBeUndefined();
  });
});
