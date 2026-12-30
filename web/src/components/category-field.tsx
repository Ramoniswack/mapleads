"use client";

import { useId, useMemo, useRef, useState } from "react";
import { cn } from "cn";
import { Tag, TextSearch } from "lucide-react";
import { CategoryIcon } from "@/components/icons";
import { parseSelector, searchCategories, selectorText, type Category } from "@/lib/presets";

export type What =
  | { kind: "preset"; category: Category }
  | { kind: "tag"; text: string }
  | { kind: "name"; text: string };

type Option = { what: What; label: string; hint?: string; group?: string };

/** Shortest text worth searching names for: "ab" would match half the map. */
export const MIN_NAME = 3;

export function whatLabel(w: What): string {
  return w.kind === "preset" ? w.category.label : w.text;
}

function optionKey(w: What) {
  return w.kind === "preset" ? w.category.name : `${w.kind}:${w.text}`;
}

/** A combobox for the presets, any raw OSM tag ("shop=bicycle"), or places
 * whose name contains the text ("momo"). */
export function CategoryField({
  text,
  onText,
  onPick,
  invalid,
}: {
  text: string;
  onText: (t: string) => void;
  onPick: (w: What) => void;
  invalid?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  const options = useMemo<Option[]>(() => {
    const t = text.trim();
    // Nothing typed: every category, under its heading.
    if (!t) return searchCategories("").map((c) => ({ what: { kind: "preset", category: c }, label: c.label, group: c.group }));
    const opts: Option[] = searchCategories(t).map((c) => ({ what: { kind: "preset", category: c }, label: c.label, hint: c.group }));
    const sel = /[=~]/.test(t) ? parseSelector(t) : undefined;
    if (sel) opts.unshift({ what: { kind: "tag", text: selectorText(sel) }, label: selectorText(sel), hint: "OSM tag" });
    else if (t.length >= MIN_NAME) opts.push({ what: { kind: "name", text: t }, label: `Places named “${t}”`, hint: "Any kind" });
    return opts;
  }, [text]);

  const pick = (o: Option) => {
    onText(whatLabel(o.what));
    onPick(o.what);
    setOpen(false);
  };

  const move = (d: number) => {
    setOpen(true);
    setActive((a) => {
      const n = (a + d + options.length) % Math.max(options.length, 1);
      listRef.current?.children[n]?.scrollIntoView({ block: "nearest" });
      return n;
    });
  };

  return (
    <div className="relative">
      <input
        id={`${id}-input`}
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={open && options[active] ? `${id}-opt-${active}` : undefined}
        aria-invalid={invalid || undefined}
        autoComplete="off"
        spellCheck={false}
        placeholder="Cafés, consultancies, bike rental…"
        aria-label="What"
        value={text}
        onChange={(e) => {
          onText(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={(e) => {
          e.target.select();
          setOpen(true);
        }}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            move(1);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            move(-1);
          } else if (e.key === "Enter" && open && options[active]) {
            e.preventDefault();
            pick(options[active]);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
        className="h-11 w-full rounded-xl border border-input bg-background pr-3 pl-10 text-[15px] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 aria-invalid:border-destructive"
      />
      <CategoryIcon
        name={options[0]?.what.kind === "preset" && text ? options[0].what.category.name : undefined}
        className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-muted-foreground"
      />
      {open && options.length > 0 && (
        <ul
          id={`${id}-list`}
          ref={listRef}
          role="listbox"
          className="absolute top-full right-0 left-0 z-30 mt-1.5 max-h-80 overflow-y-auto overscroll-contain rounded-xl border bg-popover p-1 shadow-lg"
        >
          {options.map((o, i) => (
            <li
              key={optionKey(o.what)}
              id={`${id}-opt-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(o)}
              onMouseMove={() => setActive(i)}
              className={cn(
                "flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm",
                i === active && "bg-accent text-accent-foreground",
                // A heading above the first category of each group.
                o.group &&
                  o.group !== options[i - 1]?.group &&
                  "relative mt-7 before:pointer-events-none before:absolute before:-top-6 before:left-2.5 before:text-[11px] before:font-semibold before:tracking-wide before:text-muted-foreground before:uppercase before:content-[attr(data-group)] first:mt-6",
              )}
              data-group={o.group}
            >
              {o.what.kind === "preset" ? (
                <CategoryIcon name={o.what.category.name} className="size-4 text-muted-foreground" />
              ) : o.what.kind === "tag" ? (
                <Tag className="size-4 text-muted-foreground" aria-hidden />
              ) : (
                <TextSearch className="size-4 text-muted-foreground" aria-hidden />
              )}
              <span className={cn("flex-1 truncate", o.what.kind === "tag" && "font-mono text-[13px]")}>{o.label}</span>
              {o.hint && <span className="shrink-0 text-xs text-muted-foreground">{o.hint}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
