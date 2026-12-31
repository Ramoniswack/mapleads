"use client";

import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { browser } from "react-dom";
import { cn } from "cn";
import {
  ArrowDownUp, ChevronDown, Download, Link2, List, LoaderCircle, Map as MapIcon, Pencil, Phone, Search, X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CategoryField, MIN_NAME, whatLabel, type What } from "@/components/category-field";
import { PlaceField } from "@/components/place-field";
import { GitHubIcon } from "@/components/icons";
import { LeadList } from "@/components/lead-list";
import { Logo } from "@/components/logo";
import { MapView, type FitRequest } from "@/components/map-view";
import { copyText } from "@/lib/clipboard";
import { download, fileName, toCSV, toGeoJSON, toJSON } from "@/lib/export";
import {
  applyFilters, dedupe, fromElements, sortLeads, stats, telHref, type FilterKey, type Lead, type SortKey,
} from "@/lib/leads";
import { bboxKm2, buildQuery, geocode, overpass, scopeBox, scopeFor, SearchError, type BBox, type Place, type Scope } from "@/lib/osm";
import { getCategory, lookup, nameSelector, parseSelector, type Selector } from "@/lib/presets";

// A picked suggestion carries its place, so there's nothing to geocode.
type Where = { kind: "place"; text: string; place?: Place } | { kind: "bbox"; bbox: BBox };

type Result =
  | { status: "idle" }
  | { status: "loading"; stage: string }
  | { status: "error"; message: string }
  | { status: "done"; leads: Lead[]; label: string; where: string; categoryName?: string };

const MAX_KM2 = 250_000; // about the size of Nepal plus a bit; bigger areas time out

const examples: { what: string; where: string; label: string }[] = [
  { what: "cafe", where: "Pokhara, Nepal", label: "Cafés in Pokhara" },
  { what: "travel_agency", where: "Thamel, Kathmandu", label: "Trekking agencies in Thamel" },
  { what: "dentist", where: "Berlin, Germany", label: "Dentists in Berlin" },
  { what: "gym", where: "Lalitpur, Nepal", label: "Gyms in Lalitpur" },
  { what: "coworking", where: "Lisbon, Portugal", label: "Coworking in Lisbon" },
  { what: "hotel", where: "Chitwan, Nepal", label: "Hotels in Chitwan" },
];

const filterLabels: Record<FilterKey, string> = {
  noWebsite: "No website",
  hasPhone: "Has phone",
  hasEmail: "Has email",
  hasContact: "Any contact",
};

function describeWhat(w: What): { label: string; selectors: Selector[]; param: string; categoryName?: string } | undefined {
  if (w.kind === "preset") {
    return { label: w.category.label, selectors: w.category.selectors, param: w.category.name, categoryName: w.category.name };
  }
  if (w.kind === "name") return { label: `places named “${w.text}”`, selectors: [nameSelector(w.text)], param: `name:${w.text}` };
  const sel = parseSelector(w.text);
  return sel ? { label: w.text, selectors: [sel], param: `tag:${w.text}` } : undefined;
}

function whatFromParam(p: string | null): What | undefined {
  if (!p) return undefined;
  if (p.startsWith("tag:")) return parseSelector(p.slice(4)) ? { kind: "tag", text: p.slice(4) } : undefined;
  if (p.startsWith("name:")) return p.length - 5 >= MIN_NAME ? { kind: "name", text: p.slice(5) } : undefined;
  const c = getCategory(p);
  return c ? { kind: "preset", category: c } : undefined;
}

function whereFromParams(sp: URLSearchParams): Where | undefined {
  const b = sp.get("bbox")?.split(",").map(Number);
  if (b?.length === 4 && b.every(Number.isFinite)) return { kind: "bbox", bbox: { south: b[0], west: b[1], north: b[2], east: b[3] } };
  const place = sp.get("in");
  return place ? { kind: "place", text: place } : undefined;
}

/** "Cafés" → "cafés", but "IELTS & test prep centres" and a name the user
 * typed in quotes keep their capitals. */
function lower(label: string) {
  const [head, ...rest] = label.split("“");
  const h = head.replace(/\b[A-Z][a-z]/g, (w) => w.toLowerCase());
  return [h, ...rest].join("“");
}

function short(place: string) {
  return place.split(",")[0];
}

export function Finder() {
  use(browser("Searches run in the browser against the public OpenStreetMap servers."));

  const initial = useMemo(() => {
    const sp = new URLSearchParams(window.location.search);
    const f = (sp.get("f") ?? "").split(",").filter((k): k is FilterKey => k in filterLabels);
    return { what: whatFromParam(sp.get("q")), where: whereFromParams(sp), filters: new Set(f) };
  }, []);

  const [what, setWhat] = useState<What | undefined>(initial.what);
  const [whatText, setWhatText] = useState(initial.what ? whatLabel(initial.what) : "");
  const [pickedPlace, setPickedPlace] = useState<Place | undefined>();
  // Suggestions lean towards wherever you last searched.
  const [mapCenter, setMapCenter] = useState<{ lat: number; lon: number }>();
  const [placeText, setPlaceText] = useState(initial.where?.kind === "place" ? initial.where.text : "");
  const [result, setResult] = useState<Result>(
    initial.what && initial.where ? { status: "loading", stage: "Searching…" } : { status: "idle" },
  );
  const [filters, setFilters] = useState<Set<FilterKey>>(initial.filters);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("contact");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [view, setView] = useState<"list" | "map">("list");
  const [editing, setEditing] = useState(false);
  const [fit, setFit] = useState<FitRequest>({ key: 0 });
  const [invalid, setInvalid] = useState<"what" | "where" | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const search = useCallback(async (w: What, where: Where) => {
    const d = describeWhat(w);
    if (!d) return;
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setResult({ status: "loading", stage: where.kind === "place" ? `Finding ${short(where.text)}…` : `Searching ${lower(d.label)}…` });
    setSelectedId(null);
    setEditing(false);
    try {
      let scope: Scope;
      let whereName: string;
      let frame: BBox;
      if (where.kind === "place") {
        const place = where.place ?? (await geocode(where.text, ac.signal));
        frame = scopeBox(place);
        if (bboxKm2(frame) > MAX_KM2) {
          throw new SearchError(`${short(place.name)} is too big to search at once. Try a city or a district.`, "too-big");
        }
        scope = scopeFor(place);
        whereName = place.name;
        setResult({ status: "loading", stage: `Searching ${lower(d.label)} in ${short(place.name)}…` });
      } else {
        if (bboxKm2(where.bbox) > MAX_KM2) {
          throw new SearchError("That area is too big to search at once. Zoom in to a city.", "too-big");
        }
        scope = { bbox: where.bbox };
        whereName = "this area";
        frame = where.bbox;
      }
      const els = await overpass(buildQuery(d.selectors, scope), ac.signal);
      const leads = dedupe(fromElements(els, d.selectors));
      if (ac.signal.aborted) return;
      setResult({ status: "done", leads, label: d.label, where: whereName, categoryName: d.categoryName });
      setFit((f) => ({ key: f.key + 1, bbox: frame }));
      setMapCenter({ lat: (frame.north + frame.south) / 2, lon: (frame.east + frame.west) / 2 });

      const sp = new URLSearchParams({ q: d.param });
      if (where.kind === "place") sp.set("in", where.text);
      else sp.set("bbox", [where.bbox.south, where.bbox.west, where.bbox.north, where.bbox.east].map((n) => n.toFixed(4)).join(","));
      const f = new URLSearchParams(window.location.search).get("f");
      if (f) sp.set("f", f);
      window.history.replaceState(null, "", `?${sp}`);
    } catch (e) {
      if (ac.signal.aborted) return;
      setResult({ status: "error", message: e instanceof SearchError ? e.message : "Something went wrong. Try again." });
    }
  }, []);

  // A shared link runs its search straight away.
  useEffect(() => {
    if (initial.what && initial.where) {
      const { what: w, where } = initial;
      queueMicrotask(() => search(w, where));
    }
  }, [initial, search]);

  const resolveWhat = (): What | undefined => {
    if (what) return what;
    const t = whatText.trim();
    if (!t) return undefined;
    const c = lookup(t);
    if (c) return { kind: "preset", category: c };
    if (/[=~]/.test(t) && parseSelector(t)) return { kind: "tag", text: t };
    // Not a category: look for places with that word in their name.
    if (t.length >= MIN_NAME) return { kind: "name", text: t };
    return undefined;
  };

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const w = resolveWhat();
    if (!w) {
      setInvalid("what");
      toast.error(whatText.trim() ? "Type at least 3 letters, or pick a category." : "What are you looking for?");
      return;
    }
    if (!placeText.trim()) {
      setInvalid("where");
      toast.error("Where? Type a city or an area.");
      return;
    }
    setInvalid(null);
    setWhat(w);
    search(w, { kind: "place", text: placeText.trim(), place: pickedPlace });
  };

  const runExample = (ex: (typeof examples)[number]) => {
    const c = getCategory(ex.what)!;
    const w: What = { kind: "preset", category: c };
    setWhat(w);
    setWhatText(c.label);
    setPlaceText(ex.where);
    setPickedPlace(undefined);
    search(w, { kind: "place", text: ex.where });
  };

  const searchArea = (bbox: BBox) => {
    const w = resolveWhat();
    if (!w) {
      setInvalid("what");
      toast.error("Pick what to look for first.");
      setView("list");
      return;
    }
    setWhat(w);
    search(w, { kind: "bbox", bbox });
  };

  const all = useMemo(() => (result.status === "done" ? result.leads : []), [result]);
  const shown = useMemo(() => sortLeads(applyFilters(all, filters, query), sort), [all, filters, query, sort]);
  const counts = useMemo(() => stats(all), [all]);
  const filterCounts = useMemo(() => {
    const out = {} as Record<FilterKey, number>;
    for (const k of Object.keys(filterLabels) as FilterKey[]) {
      out[k] = applyFilters(all, new Set([...filters, k]), query).length;
    }
    return out;
  }, [all, filters, query]);

  // Filters are part of the link, so a shared search shows the same list.
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    if (!sp.get("q")) return;
    if (filters.size) sp.set("f", [...filters].join(","));
    else sp.delete("f");
    window.history.replaceState(null, "", `?${sp}`);
  }, [filters]);

  const toggleFilter = (k: FilterKey) => {
    setFilters((f) => {
      const n = new Set(f);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  };

  const exportAs = (kind: "csv" | "geojson" | "json") => {
    if (result.status !== "done") return;
    const name = fileName(result.label, result.where === "this area" ? "area" : result.where, kind);
    if (kind === "csv") download(name, toCSV(shown), "text/csv;charset=utf-8");
    else if (kind === "geojson") download(name, toGeoJSON(shown), "application/geo+json");
    else download(name, toJSON(shown), "application/json");
    toast.success(`Saved ${shown.length} places to ${name}`);
  };

  const shareLink = async () => {
    if (await copyText(window.location.href)) toast.success("Link copied. It reruns this search.");
    else toast.error("Couldn't copy the link. Copy it from the address bar.");
  };

  const selected = selectedId ? shown.find((l) => l.id === selectedId) : undefined;
  const busy = result.status === "loading";
  const compact = result.status === "done" && !editing;

  const form = (
    <form onSubmit={submit} className="space-y-2.5" noValidate>
      <CategoryField
        text={whatText}
        onText={(t) => {
          setWhatText(t);
          setWhat(undefined);
          if (invalid === "what") setInvalid(null);
        }}
        onPick={(w) => {
          setWhat(w);
          setInvalid(null);
        }}
        invalid={invalid === "what"}
      />
      <div className="flex gap-2">
        <PlaceField
          text={placeText}
          onText={(t) => {
            setPlaceText(t);
            setPickedPlace(undefined);
            if (invalid === "where") setInvalid(null);
          }}
          onPick={(p) => {
            setPickedPlace(p);
            setInvalid(null);
          }}
          near={mapCenter}
          invalid={invalid === "where"}
        />
        <Button type="submit" size="xl" className="h-11 px-5" disabled={busy}>
          {busy ? <LoaderCircle className="animate-spin" /> : <Search />}
          <span className="max-sm:sr-only">Search</span>
        </Button>
      </div>
    </form>
  );

  return (
    <div className="flex h-dvh flex-col lg:flex-row">
      {/* Left: search and results */}
      <aside
        className={cn(
          "flex min-h-0 flex-col lg:h-full lg:w-[440px] lg:shrink-0 lg:border-r",
          (result.status !== "done" || view === "list") && "max-lg:flex-1",
        )}
      >
        <header className="flex items-center justify-between px-4 pt-[max(env(safe-area-inset-top),12px)] pb-2">
          <a href="./" aria-label="mapleads home">
            <Logo />
          </a>
          <Button
            variant="ghost"
            size="icon"
            className="size-9"
            render={<a href="https://github.com/Ramoniswack/mapleads" target="_blank" rel="noopener noreferrer" aria-label="Source on GitHub" />}
            nativeButton={false}
          >
            <GitHubIcon className="size-5" />
          </Button>
        </header>

        <div className="px-4 pb-3">
          {compact ? (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="flex w-full items-center gap-3 rounded-xl border bg-card px-3.5 py-2.5 text-left shadow-xs lg:hidden"
            >
              <Search className="size-4 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate text-[15px]">
                <span className="font-medium">{result.label}</span>
                <span className="text-muted-foreground"> in {short(result.where)}</span>
              </span>
              <Pencil className="size-4 text-muted-foreground" />
            </button>
          ) : null}
          <div className={cn(compact && "max-lg:hidden")}>{form}</div>
        </div>

        {/* Mobile list/map switch */}
        {result.status === "done" && (
          <div className="px-4 pb-2 lg:hidden">
            <div className="grid grid-cols-2 rounded-xl bg-muted p-1" role="tablist" aria-label="View">
              {(["list", "map"] as const).map((v) => (
                <button
                  key={v}
                  role="tab"
                  aria-selected={view === v}
                  onClick={() => setView(v)}
                  className={cn(
                    "flex h-9 items-center justify-center gap-2 rounded-lg text-sm font-medium text-muted-foreground transition",
                    view === v && "bg-background text-foreground shadow-sm",
                  )}
                >
                  {v === "list" ? <List className="size-4" /> : <MapIcon className="size-4" />}
                  {v === "list" ? `List · ${shown.length}` : "Map"}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className={cn("relative min-h-0 flex-1", result.status === "done" && view === "map" && "max-lg:hidden")}>
          <div className="absolute inset-0 overflow-y-auto overscroll-contain">
            {result.status === "idle" && <Intro onExample={runExample} />}
            {result.status === "loading" && <Loading stage={result.stage} />}
            {result.status === "error" && (
              <div className="m-4 rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
                <p className="font-medium text-destructive">{result.message}</p>
                <Button variant="outline" className="mt-3" onClick={() => submit()}>
                  Try again
                </Button>
              </div>
            )}
            {result.status === "done" && (
              <>
                <div className="space-y-3 border-b px-4 pb-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h1 className="text-lg leading-tight font-semibold tracking-tight">
                        {counts.total.toLocaleString()} {lower(result.label)}
                      </h1>
                      <p className="truncate text-[13px] text-muted-foreground">in {result.where}</p>
                    </div>
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={<Button variant="outline" className="h-9 shrink-0 rounded-lg" disabled={!shown.length} />}
                      >
                        <Download /> Export <ChevronDown className="size-3.5 opacity-60" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-60">
                        <DropdownMenuItem onClick={() => exportAs("csv")}>
                          <Download /> CSV for Excel or Sheets
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => exportAs("geojson")}>
                          <MapIcon /> GeoJSON for Google My Maps
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => exportAs("json")}>
                          <Download /> JSON
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={shareLink}>
                          <Link2 /> Copy link to this search
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>

                  <dl className="grid grid-cols-3 gap-2 text-center">
                    <Stat label="with phone" value={counts.phone} total={counts.total} />
                    <Stat label="with website" value={counts.website} total={counts.total} />
                    <Stat label="with email" value={counts.email} total={counts.total} />
                  </dl>

                  <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none]" role="group" aria-label="Filters">
                    {(Object.keys(filterLabels) as FilterKey[]).map((k) => {
                      const on = filters.has(k);
                      return (
                        <button
                          key={k}
                          type="button"
                          aria-pressed={on}
                          onClick={() => toggleFilter(k)}
                          className={cn(
                            "flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition",
                            on ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-muted",
                          )}
                        >
                          {filterLabels[k]}
                          <span className={cn("tabular-nums", on ? "opacity-80" : "text-muted-foreground")}>{filterCounts[k]}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between text-[13px] text-muted-foreground">
                    <span aria-live="polite">
                      {shown.length === all.length ? `${all.length.toLocaleString()} places` : `${shown.length.toLocaleString()} of ${all.length.toLocaleString()} shown`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSort((s) => (s === "contact" ? "name" : "contact"))}
                      className="flex items-center gap-1 rounded-md px-1.5 py-0.5 hover:bg-muted hover:text-foreground"
                    >
                      <ArrowDownUp className="size-3.5" />
                      {sort === "contact" ? "Most contact info first" : "A–Z"}
                    </button>
                  </div>

                  {all.length > 8 && (
                    <div className="relative">
                      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                      <input
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Filter by name or address"
                        aria-label="Filter by name or address"
                        className="h-9 w-full rounded-lg border border-input bg-background pr-3 pl-9 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
                      />
                    </div>
                  )}
                </div>

                {shown.length ? (
                  <LeadList
                    leads={shown}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
                    categoryName={result.categoryName}
                    area={result.where === "this area" ? "" : short(result.where)}
                  />
                ) : (
                  <Empty
                    hasAny={all.length > 0}
                    onClear={() => {
                      setFilters(new Set());
                      setQuery("");
                    }}
                  />
                )}

                <p className="px-4 py-6 text-center text-xs text-muted-foreground">
                  Data © OpenStreetMap contributors (ODbL). Missing a place? Anyone can add it on{" "}
                  <a href="https://www.openstreetmap.org" target="_blank" rel="noopener noreferrer" className="underline">
                    openstreetmap.org
                  </a>
                  .
                </p>
              </>
            )}
          </div>
        </div>
      </aside>

      {/* Right: map. On phones it shows when the Map tab is on. */}
      <MapView
        leads={shown}
        selectedId={selectedId}
        onSelect={setSelectedId}
        fit={fit}
        onSearchArea={searchArea}
        searching={busy}
        notice={
          result.status === "loading"
            ? { text: result.stage, busy: true }
            : result.status === "error"
              ? { text: result.message }
              : result.status === "done" && shown.length === 0
                ? { text: all.length ? "Nothing matches your filters" : "Nothing mapped here. Try another area." }
                : undefined
        }
        className={cn("min-h-0 flex-1", (result.status !== "done" || view === "list") && "max-lg:hidden")}
      />

      {/* Phones: the place picked on the map */}
      {view === "map" && selected && (
        <div className="fixed inset-x-3 bottom-[max(env(safe-area-inset-bottom),12px)] z-20 rounded-2xl border bg-card p-3.5 shadow-xl lg:hidden">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{selected.name}</p>
              <p className="truncate text-[13px] text-muted-foreground">
                {[selected.address, selected.city].filter(Boolean).join(", ") ||
                  selected.category.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase())}
              </p>
            </div>
            <button type="button" aria-label="Close" onClick={() => setSelectedId(null)} className="-m-1 rounded-md p-1 text-muted-foreground hover:bg-muted">
              <X className="size-4" />
            </button>
          </div>
          <div className="mt-3 flex gap-2">
            {selected.phone && (
              <Button className="h-10 flex-1 rounded-lg" render={<a href={telHref(selected.phone)} />} nativeButton={false}>
                <Phone /> Call
              </Button>
            )}
            <Button variant="outline" className="h-10 flex-1 rounded-lg" onClick={() => setView("list")}>
              Details
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, total }: { label: string; value: number; total: number }) {
  const pct = total ? Math.round((value / total) * 100) : 0;
  return (
    <div className="rounded-xl bg-muted/60 px-2 py-2">
      <dd className="flex items-baseline justify-center gap-1 leading-none tabular-nums">
        <span className="text-base font-semibold">{value.toLocaleString()}</span>
        <span className="text-[11px] text-muted-foreground">{pct}%</span>
      </dd>
      <dt className="mt-1 text-[11px] text-muted-foreground">{label}</dt>
    </div>
  );
}

function Intro({ onExample }: { onExample: (ex: (typeof examples)[number]) => void }) {
  return (
    <div className="px-4 pt-4 pb-8">
      <h1 className="text-[26px] leading-tight font-semibold tracking-tight text-balance">
        Find businesses to contact, anywhere.
      </h1>
      <p className="mt-2 text-[15px] text-pretty text-muted-foreground">
        Every café, hotel, clinic or agency in a city, with phone numbers, websites and emails. Spot the ones with no website
        and export the list to Excel.
      </p>
      <p className="mt-6 mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">Try</p>
      <div className="flex flex-wrap gap-2">
        {examples.map((ex) => (
          <button
            key={ex.label}
            type="button"
            onClick={() => onExample(ex)}
            className="rounded-full border bg-card px-3.5 py-2 text-sm transition hover:border-primary/50 hover:bg-accent"
          >
            {ex.label}
          </button>
        ))}
      </div>
      <ul className="mt-8 space-y-3 text-sm text-muted-foreground">
        <li>
          <span className="font-medium text-foreground">Free and legal.</span> The data is OpenStreetMap&apos;s, open for any use with
          credit. No scraping, no account, no API key.
        </li>
        <li>
          <span className="font-medium text-foreground">Private.</span> Searches go straight from your browser to the public
          OpenStreetMap servers.
        </li>
        <li>
          <span className="font-medium text-foreground">Prefer the terminal?</span>{" "}
          <a href="https://github.com/Ramoniswack/mapleads#install" className="underline" target="_blank" rel="noopener noreferrer">
            Get the CLI
          </a>
          .
        </li>
      </ul>
    </div>
  );
}

function Loading({ stage }: { stage: string }) {
  return (
    <div aria-live="polite">
      <p className="flex items-center gap-2 px-4 pt-2 pb-3 text-sm text-muted-foreground">
        <LoaderCircle className="size-4 animate-spin" /> {stage}
      </p>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div key={i} className="flex gap-3 px-4 py-3" aria-hidden>
          <div className="size-9 animate-pulse rounded-xl bg-muted" />
          <div className="flex-1 space-y-2 pt-1">
            <div className="h-3.5 w-1/2 animate-pulse rounded bg-muted" />
            <div className="h-3 w-3/4 animate-pulse rounded bg-muted" />
          </div>
        </div>
      ))}
    </div>
  );
}

function Empty({ hasAny, onClear }: { hasAny: boolean; onClear: () => void }) {
  return (
    <div className="px-6 py-12 text-center">
      <p className="font-medium">{hasAny ? "Nothing matches these filters" : "Nothing mapped here yet"}</p>
      <p className="mt-1 text-sm text-muted-foreground">
        {hasAny
          ? "Turn a filter off to see more places."
          : "OpenStreetMap has no places like this in the area. Try a nearby city or a wider category."}
      </p>
      {hasAny && (
        <Button variant="outline" className="mt-4" onClick={onClear}>
          Clear filters
        </Button>
      )}
    </div>
  );
}
