// CSV for spreadsheets, GeoJSON for maps, JSON for scripts. Same columns as
// the Go CLI.
import type { Lead } from "./leads";

const columns: [string, (l: Lead) => string][] = [
  ["name", (l) => l.name],
  ["category", (l) => l.category],
  ["phone", (l) => l.phone],
  ["email", (l) => l.email],
  ["website", (l) => l.website],
  ["facebook", (l) => l.facebook],
  ["instagram", (l) => l.instagram],
  ["address", (l) => l.address],
  ["city", (l) => l.city],
  ["opening_hours", (l) => l.openingHours],
  ["lat", (l) => l.lat.toFixed(6)],
  ["lon", (l) => l.lon.toFixed(6)],
  ["osm", (l) => l.osm],
];

function cell(v: string): string {
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** CSV with a byte-order mark so Excel reads names like "Café" correctly. */
export function toCSV(leads: Lead[]): string {
  const rows = [columns.map(([h]) => h), ...leads.map((l) => columns.map(([, get]) => cell(get(l))))];
  return "\uFEFF" + rows.map((r) => r.join(",")).join("\r\n") + "\r\n";
}

function plain(l: Lead) {
  return Object.fromEntries(columns.map(([h, get]) => [h, h === "lat" || h === "lon" ? Number(get(l)) : get(l)]).filter(([, v]) => v !== ""));
}

export function toJSON(leads: Lead[]): string {
  return JSON.stringify(leads.map(plain), null, 2) + "\n";
}

/** GeoJSON puts longitude first. */
export function toGeoJSON(leads: Lead[]): string {
  return (
    JSON.stringify(
      {
        type: "FeatureCollection",
        features: leads.map((l) => ({
          type: "Feature",
          geometry: { type: "Point", coordinates: [l.lon, l.lat] },
          properties: plain(l),
        })),
      },
      null,
      2,
    ) + "\n"
  );
}

export function fileName(what: string, where: string, ext: string): string {
  const slug = (s: string) =>
    s
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^\w\s-]/g, "")
      .trim()
      .replace(/[\s_]+/g, "-")
      .slice(0, 40);
  return `${[slug(what), slug(where.split(",")[0])].filter(Boolean).join("-") || "leads"}.${ext}`;
}

export function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
