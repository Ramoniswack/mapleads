// The same presets the Go CLI embeds, so both search identical tags.
import data from "../../../internal/lead/presets.json";

/** Matches elements whose tag `key` has one of `values`, or, with `pattern`,
 * whose `key` contains the pattern (case-insensitive). Same as osm.Selector. */
export type Selector = { key: string; values: string[]; pattern?: string };
export type Category = { name: string; label: string; group: string; selectors: Selector[] };

export const categories: Category[] = data.categories.map((c) => ({
  ...c,
  selectors: c.selectors.map((s: { key: string; values?: string[]; pattern?: string }) => ({
    key: s.key,
    values: s.values ?? [],
    ...(s.pattern ? { pattern: s.pattern } : {}),
  })),
}));
export const groups: string[] = [...new Set(categories.map((c) => c.group))];
const byName = new Map(categories.map((c) => [c.name, c]));
const aliases: Record<string, string> = data.aliases;

/** Resolves what someone typed ("Coffee", "trekking", "real-estate"). */
export function lookup(word: string): Category | undefined {
  let w = word.trim().toLowerCase().replace(/[\s-]+/g, "_");
  w = aliases[w] ?? w;
  return byName.get(w);
}

export function getCategory(name: string): Category | undefined {
  return byName.get(name);
}

/** Reads "amenity=cafe", "shop=hairdresser|barber", "craft" or "name~momo". */
export function parseSelector(s: string): Selector | undefined {
  const t = s.trim();
  const m = /[=~]/.exec(t);
  if (m && m[0] === "~") {
    const key = t.slice(0, m.index).trim();
    const pattern = t.slice(m.index + 1).trim();
    if (!key || !pattern) return undefined;
    try {
      new RegExp(pattern, "i");
    } catch {
      return undefined;
    }
    return { key, values: [], pattern };
  }
  const [rawKey, ...rest] = t.split("=");
  const key = rawKey.trim();
  if (!key) return undefined;
  const values = rest
    .join("=")
    .split("|")
    .map((v) => v.trim())
    .filter(Boolean);
  return { key, values };
}

export function selectorText(s: Selector): string {
  if (s.pattern) return `${s.key}~${s.pattern}`;
  return s.values.length ? `${s.key}=${s.values.join("|")}` : s.key;
}

/** A selector for places whose name contains the text, taken literally. */
export function nameSelector(text: string): Selector {
  return { key: "name", values: [], pattern: text.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&") };
}

/** Categories whose name, label or aliases match the text, best first. */
export function searchCategories(text: string): Category[] {
  const q = text.trim().toLowerCase();
  if (!q) return categories;
  const hits = new Map<Category, number>();
  const exact = lookup(q);
  if (exact) hits.set(exact, 0);
  for (const c of categories) {
    const label = c.label.toLowerCase();
    if (label.startsWith(q) || c.name.startsWith(q)) hits.set(c, Math.min(hits.get(c) ?? 1, 1));
    else if (label.includes(q) || c.name.includes(q.replace(/\s+/g, "_"))) hits.set(c, Math.min(hits.get(c) ?? 2, 2));
  }
  for (const [alias, target] of Object.entries(aliases)) {
    const c = byName.get(target);
    if (c && alias.startsWith(q) && !hits.has(c)) hits.set(c, 2);
  }
  return [...hits.entries()].sort((a, b) => a[1] - b[1] || a[0].label.localeCompare(b[0].label)).map(([c]) => c);
}
