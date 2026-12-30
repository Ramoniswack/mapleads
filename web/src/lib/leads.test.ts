import { describe, expect, it } from "vitest";
import { fileName, toCSV, toGeoJSON, toJSON } from "./export";
import { applyFilters, dedupe, fromElement, fromElements, sortLeads, stats, telHref, websiteHref, type Lead } from "./leads";
import type { Element } from "./osm";
import { categories, lookup, parseSelector, searchCategories } from "./presets";

const cafe = [{ key: "amenity", values: ["cafe"] }];

const lead = (over: Partial<Lead>): Lead => ({
  id: "node/1", name: "", category: "", phone: "", email: "", website: "", facebook: "", instagram: "",
  address: "", city: "", openingHours: "", lat: 0, lon: 0, osm: "", ...over,
});

describe("fromElement", () => {
  it("merges the different contact tags (same case as the Go test)", () => {
    const e: Element = {
      type: "way", id: 7, center: { lat: 28.21, lon: 83.96 },
      tags: {
        name: "Lakeside Brew", amenity: "cafe",
        phone: "+977 61-123456; +977 9800000000", "contact:mobile": "+9779800000000",
        "contact:website": "https://brew.example", "contact:facebook": "https://facebook.com/brew",
        "addr:street": "Lakeside Road", "addr:housenumber": "12", "addr:suburb": "Baidam", "addr:city": "Pokhara",
      },
    };
    expect(fromElement(e, cafe)).toEqual(lead({
      id: "way/7", name: "Lakeside Brew", category: "cafe",
      phone: "+977 61-123456; +977 9800000000", website: "https://brew.example",
      facebook: "https://facebook.com/brew", address: "12 Lakeside Road, Baidam", city: "Pokhara",
      lat: 28.21, lon: 83.96, osm: "https://www.openstreetmap.org/way/7",
    }));
  });

  it("drops unnamed places and sorts by name", () => {
    const els: Element[] = [
      { type: "node", id: 1, tags: { name: "zen cafe" } },
      { type: "node", id: 2, tags: { amenity: "cafe" } },
      { type: "node", id: 3, tags: { name: "Alpha" } },
    ];
    expect(fromElements(els, cafe).map((l) => l.name)).toEqual(["Alpha", "zen cafe"]);
  });
});

describe("dedupe", () => {
  it("merges nearby entries with the same name and keeps branches apart", () => {
    const got = dedupe([
      lead({ name: "Himalayan Java", lat: 27.715, lon: 85.312, phone: "01-1" }),
      lead({ name: "himalayan  java", lat: 27.7152, lon: 85.3121, website: "https://hj.example" }),
      lead({ name: "Himalayan Java", lat: 27.68, lon: 85.32 }),
    ]);
    expect(got).toHaveLength(2);
    expect(got[0]).toMatchObject({ phone: "01-1", website: "https://hj.example" });
  });
});

describe("filters", () => {
  const leads = [
    lead({ name: "a", phone: "1" }),
    lead({ name: "b", website: "w" }),
    lead({ name: "c", email: "e", website: "w", address: "Thamel" }),
    lead({ name: "d", instagram: "i" }),
    lead({ name: "e" }),
  ];
  const names = (ls: Lead[]) => ls.map((l) => l.name);

  it("combine like the CLI flags", () => {
    expect(names(applyFilters(leads, new Set()))).toEqual(["a", "b", "c", "d", "e"]);
    expect(names(applyFilters(leads, new Set(["noWebsite"])))).toEqual(["a", "d", "e"]);
    expect(names(applyFilters(leads, new Set(["hasPhone"])))).toEqual(["a"]);
    expect(names(applyFilters(leads, new Set(["hasEmail"])))).toEqual(["c"]);
    expect(names(applyFilters(leads, new Set(["hasContact"])))).toEqual(["a", "c", "d"]);
    expect(names(applyFilters(leads, new Set(["noWebsite", "hasContact"])))).toEqual(["a", "d"]);
  });

  it("search names and addresses", () => {
    expect(names(applyFilters(leads, new Set(), "thamel"))).toEqual(["c"]);
  });

  it("sort the most reachable first, keeping name order within a tier", () => {
    expect(names(sortLeads(leads, "contact"))).toEqual(["a", "c", "d", "b", "e"]);
    expect(names(sortLeads(leads, "name"))).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("count contact details", () => {
    expect(stats(leads)).toEqual({ total: 5, phone: 1, website: 2, email: 1 });
  });
});

describe("links", () => {
  it("dials the first number", () => expect(telHref("+977 61-123456; 9800")).toBe("tel:+97761123456"));
  it("adds a scheme to bare websites", () => {
    expect(websiteHref("brew.example")).toBe("https://brew.example");
    expect(websiteHref("http://x.example")).toBe("http://x.example");
  });
});

describe("presets", () => {
  it("are the 32 categories the CLI has", () => expect(categories).toHaveLength(32));
  it("resolve aliases", () => {
    expect(lookup("Coffee")?.name).toBe("cafe");
    expect(lookup("Travel Agency")?.name).toBe("travel_agency");
    expect(lookup("trekking")?.name).toBe("travel_agency");
    expect(lookup("spaceport")).toBeUndefined();
  });
  it("search by label and alias", () => {
    expect(searchCategories("hot")[0].name).toBe("hotel");
    expect(searchCategories("trek")[0].name).toBe("travel_agency");
    expect(searchCategories("coffee")[0].name).toBe("cafe");
  });
  it("parse raw tags", () => {
    expect(parseSelector("shop=hairdresser|barber")).toEqual({ key: "shop", values: ["hairdresser", "barber"] });
    expect(parseSelector("craft")).toEqual({ key: "craft", values: [] });
    expect(parseSelector("=x")).toBeUndefined();
  });
});

describe("export", () => {
  const sample = [lead({ name: 'Café "Pokhara", Lakeside', category: "cafe", phone: "061-1; 98000", lat: 28.2096, lon: 83.9586, osm: "https://www.openstreetmap.org/node/1" })];

  it("writes Excel-friendly CSV", () => {
    const csv = toCSV(sample);
    expect(csv.startsWith("\uFEFFname,category,phone,email,website,facebook,instagram,address,city,opening_hours,lat,lon,osm\r\n")).toBe(true);
    expect(csv).toContain('"Café ""Pokhara"", Lakeside",cafe,061-1; 98000,,,,,,,,28.209600,83.958600,');
  });

  it("puts longitude first in GeoJSON", () => {
    const fc = JSON.parse(toGeoJSON(sample));
    expect(fc.features[0].geometry.coordinates).toEqual([83.9586, 28.2096]);
    expect(fc.features[0].properties).toMatchObject({ name: sample[0].name, lat: 28.2096 });
    expect(fc.features[0].properties.email).toBeUndefined();
  });

  it("writes JSON arrays", () => expect(JSON.parse(toJSON([]))).toEqual([]));

  it("names files after the search", () => {
    expect(fileName("Cafés", "Pokhara, Kaski, Nepal", "csv")).toBe("cafes-pokhara.csv");
    expect(fileName("", "", "json")).toBe("leads.json");
  });
});
