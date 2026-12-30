// Turns OSM elements into contactable businesses. Mirrors internal/lead.
import type { Element } from "./osm";
import type { Selector } from "./presets";

export type Lead = {
  id: string; // "node/123"
  name: string;
  category: string;
  phone: string;
  email: string;
  website: string;
  facebook: string;
  instagram: string;
  address: string;
  city: string;
  openingHours: string;
  lat: number;
  lon: number;
  osm: string;
};

function first(t: Record<string, string>, ...keys: string[]): string {
  for (const k of keys) {
    const v = t[k]?.trim();
    if (v) return v;
  }
  return "";
}

// Every value of the keys, splitting OSM's ";" lists (and "," some mappers
// use) and dropping repeats, so phone=… and mobile=… keep both numbers.
function joinAll(t: Record<string, string>, ...keys: string[]): string {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const k of keys) {
    for (const raw of (t[k] ?? "").split(/[;,]/)) {
      const v = raw.trim();
      const norm = v.replace(/[\s-]/g, "");
      if (v && !seen.has(norm)) {
        seen.add(norm);
        out.push(v);
      }
    }
  }
  return out.join("; ");
}

function address(t: Record<string, string>): string {
  if (t["addr:full"]) return t["addr:full"];
  const street = `${t["addr:housenumber"] ?? ""} ${t["addr:street"] ?? ""}`.trim();
  return [street, t["addr:place"], t["addr:suburb"], t["addr:neighbourhood"]]
    .map((p) => (p ?? "").trim())
    .filter(Boolean)
    .join(", ");
}

export function fromElement(e: Element, sels: Selector[]): Lead {
  const t = e.tags ?? {};
  const lat = e.center?.lat ?? e.lat ?? 0;
  const lon = e.center?.lon ?? e.lon ?? 0;
  // A pattern selector (name~paraglid) says nothing about the kind of
  // place, so fall back to its main tag.
  let category = "";
  for (const s of sels) {
    if (t[s.key] !== undefined && !s.pattern) {
      category = t[s.key];
      break;
    }
  }
  if (!category) category = first(t, "shop", "office", "amenity", "tourism", "craft", "healthcare", "leisure", "sport");
  return {
    id: `${e.type}/${e.id}`,
    name: first(t, "name", "name:en", "brand"),
    category,
    phone: joinAll(t, "phone", "contact:phone", "mobile", "contact:mobile"),
    email: joinAll(t, "email", "contact:email"),
    website: first(t, "website", "contact:website", "url"),
    facebook: first(t, "contact:facebook", "facebook"),
    instagram: first(t, "contact:instagram", "instagram"),
    address: address(t),
    city: first(t, "addr:city", "addr:town", "addr:village"),
    openingHours: t["opening_hours"] ?? "",
    lat,
    lon,
    osm: `https://www.openstreetmap.org/${e.type}/${e.id}`,
  };
}

/** Converts, drops unnamed places and sorts by name. */
export function fromElements(els: Element[], sels: Selector[]): Lead[] {
  return els
    .map((e) => fromElement(e, sels))
    .filter((l) => l.name)
    .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
}

function meters(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const rad = Math.PI / 180;
  const dLat = (bLat - aLat) * rad;
  const dLon = (bLon - aLon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

const SAME_SPOT = 60; // meters: a shop mapped as a point and as its building

const fillable = ["category", "phone", "email", "website", "facebook", "instagram", "address", "city", "openingHours"] as const;

/** Merges same-name entries within 60 m, keeping every contact detail. */
export function dedupe(leads: Lead[]): Lead[] {
  const out: Lead[] = [];
  const byName = new Map<string, number[]>();
  for (const l of leads) {
    const key = l.name.toLowerCase().split(/\s+/).filter(Boolean).join(" ");
    const idx = key ? (byName.get(key) ?? []) : [];
    const match = idx.find((i) => meters(out[i].lat, out[i].lon, l.lat, l.lon) <= SAME_SPOT);
    if (match !== undefined) {
      const m = { ...out[match] };
      for (const f of fillable) if (!m[f]) m[f] = l[f];
      out[match] = m;
    } else {
      if (key) byName.set(key, [...idx, out.length]);
      out.push(l);
    }
  }
  return out;
}

export type FilterKey = "noWebsite" | "hasPhone" | "hasEmail" | "hasContact";

export const filterTests: Record<FilterKey, (l: Lead) => boolean> = {
  noWebsite: (l) => !l.website,
  hasPhone: (l) => !!l.phone,
  hasEmail: (l) => !!l.email,
  hasContact: (l) => !!(l.phone || l.email || l.facebook || l.instagram),
};

export function applyFilters(leads: Lead[], on: Set<FilterKey>, text = ""): Lead[] {
  const q = text.trim().toLowerCase();
  return leads.filter(
    (l) =>
      [...on].every((k) => filterTests[k](l)) &&
      (!q || l.name.toLowerCase().includes(q) || l.address.toLowerCase().includes(q) || l.category.includes(q)),
  );
}

export type Stats = { total: number; phone: number; website: number; email: number };

export function stats(leads: Lead[]): Stats {
  return {
    total: leads.length,
    phone: leads.filter((l) => l.phone).length,
    website: leads.filter((l) => l.website).length,
    email: leads.filter((l) => l.email).length,
  };
}

/** A tel: link for the first number, with spaces and dashes removed. */
export function telHref(phone: string): string {
  return `tel:${phone.split(";")[0].replace(/[^\d+]/g, "")}`;
}

export function websiteHref(url: string): string {
  return /^https?:\/\//i.test(url) ? url : `https://${url}`;
}

export function socialHref(value: string, site: "facebook" | "instagram"): string {
  if (/^https?:\/\//i.test(value)) return value;
  return `https://www.${site}.com/${value.replace(/^@/, "")}`;
}

/** How reachable a place is: phone counts most, then email, then socials. */
export function contactScore(l: Lead): number {
  return (l.phone ? 4 : 0) + (l.email ? 2 : 0) + (l.facebook || l.instagram ? 1 : 0);
}

export type SortKey = "contact" | "name";

/** Best-reachable first (then by name), or plain A–Z. Stable. */
export function sortLeads(leads: Lead[], by: SortKey): Lead[] {
  if (by === "name") return leads;
  return [...leads].sort((a, b) => contactScore(b) - contactScore(a));
}
