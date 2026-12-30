"use client";

import { useEffect, useId, useRef, useState } from "react";
import { cn } from "cn";
import { MapPin, X } from "lucide-react";
import { suggestPlaces, type Place, type Suggestion } from "@/lib/osm";

/** The "where" box: free text, with place suggestions as you type. Picking a
 * suggestion hands over the place itself, so the search skips geocoding. */
export function PlaceField({
  text,
  onText,
  onPick,
  near,
  invalid,
}: {
  text: string;
  onText: (t: string) => void;
  onPick: (p: Place) => void;
  near?: { lat: number; lon: number };
  invalid?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [items, setItems] = useState<Suggestion[]>([]);
  const [typed, setTyped] = useState(false);
  const nearRef = useRef(near);
  useEffect(() => {
    nearRef.current = near;
  }, [near]);

  // Ask only after a pause in typing, and drop answers to older text.
  useEffect(() => {
    if (!typed) return;
    const q = text.trim();
    if (q.length < 2) {
      const t = setTimeout(() => setItems([]), 0);
      return () => clearTimeout(t);
    }
    const ac = new AbortController();
    const t = setTimeout(() => {
      suggestPlaces(q, nearRef.current, ac.signal)
        .then((s) => {
          setItems(s);
          setActive(-1);
        })
        .catch(() => {});
    }, 250);
    return () => {
      clearTimeout(t);
      ac.abort();
    };
  }, [text, typed]);

  const pick = (s: Suggestion) => {
    onText(s.detail ? `${s.title}, ${s.detail}` : s.title);
    onPick(s.place);
    setTyped(false);
    setOpen(false);
  };

  const show = open && items.length > 0;

  return (
    <div className="relative flex-1">
      <MapPin className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <input
        role="combobox"
        aria-label="Where"
        aria-expanded={show}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={show && active >= 0 ? `${id}-opt-${active}` : undefined}
        aria-invalid={invalid || undefined}
        // Not an address: keep the browser's address autofill off this box.
        name="mapleads-area"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="search"
        placeholder="City or area, e.g. Pokhara"
        value={text}
        onChange={(e) => {
          onText(e.target.value);
          setTyped(true);
          setOpen(true);
        }}
        onFocus={(e) => {
          e.target.select();
          setOpen(true);
        }}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (!show) return;
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            const d = e.key === "ArrowDown" ? 1 : -1;
            // -1 is the text itself, so you can arrow back to what you typed.
            setActive((a) => {
              const n = a + d;
              return n < -1 ? items.length - 1 : n >= items.length ? -1 : n;
            });
          } else if (e.key === "Enter" && active >= 0 && items[active]) {
            e.preventDefault();
            pick(items[active]);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
        className="h-11 w-full rounded-xl border border-input bg-background pr-9 pl-10 text-[15px] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 aria-invalid:border-destructive"
      />
      {text && (
        <button
          type="button"
          aria-label="Clear place"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onText("");
            setItems([]);
          }}
          className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:bg-muted"
        >
          <X className="size-4" />
        </button>
      )}
      {show && (
        <ul
          id={`${id}-list`}
          role="listbox"
          className="absolute top-full right-0 left-0 z-30 mt-1.5 overflow-hidden rounded-xl border bg-popover p-1 shadow-lg"
        >
          {items.map((s, i) => (
            <li
              key={`${s.place.osmType}${s.place.osmId}`}
              id={`${id}-opt-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(s)}
              onMouseMove={() => setActive(i)}
              className={cn("flex cursor-pointer items-start gap-2.5 rounded-lg px-2.5 py-2", i === active && "bg-accent text-accent-foreground")}
            >
              <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{s.title}</span>
                {s.detail && <span className="block truncate text-xs text-muted-foreground">{s.detail}</span>}
              </span>
            </li>
          ))}
          <li role="presentation" className="px-2.5 pt-1 pb-0.5 text-right text-[10px] text-muted-foreground">
            Suggestions by Photon · © OpenStreetMap
          </li>
        </ul>
      )}
    </div>
  );
}
