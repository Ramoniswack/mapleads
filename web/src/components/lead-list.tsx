"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "cn";
import { Clock, Copy, ExternalLink, Globe, Mail, MapPin, Navigation, Phone } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { CategoryIcon, FacebookIcon, InstagramIcon } from "@/components/icons";
import { copyText } from "@/lib/clipboard";
import { socialHref, telHref, websiteHref, type Lead } from "@/lib/leads";

const PAGE = 100;

export function LeadList({
  leads,
  selectedId,
  onSelect,
  categoryName,
}: {
  leads: Lead[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  categoryName?: string;
}) {
  const [limit, setLimit] = useState(PAGE);
  const [prevLeads, setPrevLeads] = useState(leads);
  if (prevLeads !== leads) {
    setPrevLeads(leads);
    setLimit(PAGE);
  }
  // A place picked on the map may be further down than the rows shown.
  const selectedIndex = selectedId ? leads.findIndex((l) => l.id === selectedId) : -1;
  const shown = Math.max(limit, selectedIndex + 1);

  return (
    <div>
      <ul className="divide-y">
        {leads.slice(0, shown).map((l) => (
          <LeadRow
            key={l.id}
            lead={l}
            selected={l.id === selectedId}
            onToggle={() => onSelect(l.id === selectedId ? null : l.id)}
            categoryName={categoryName}
          />
        ))}
      </ul>
      {leads.length > shown && (
        <div className="p-4">
          <Button variant="outline" className="h-10 w-full rounded-xl" onClick={() => setLimit(shown + PAGE)}>
            Show {Math.min(PAGE, leads.length - shown)} more of {leads.length - shown}
          </Button>
        </div>
      )}
    </div>
  );
}

function pretty(cat: string) {
  return cat.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

function LeadRow({
  lead: l,
  selected,
  onToggle,
  categoryName,
}: {
  lead: Lead;
  selected: boolean;
  onToggle: () => void;
  categoryName?: string;
}) {
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (selected) ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selected]);

  const where = [l.address, l.city].filter(Boolean).join(", ");
  const phones = l.phone ? l.phone.split("; ") : [];

  return (
    <li ref={ref} className={cn("transition-colors", selected ? "bg-accent/60" : "hover:bg-muted/50")}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={selected}
        className="flex w-full items-start gap-3 px-4 py-3 text-left outline-none focus-visible:bg-muted"
      >
        <span
          className={cn(
            "mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl",
            l.phone ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-400" : "bg-muted text-muted-foreground",
          )}
        >
          <CategoryIcon name={categoryName} kind={l.category} className="size-4.5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className="truncate font-medium">{l.name}</span>
            {!l.website && (l.phone || l.email || l.facebook || l.instagram) && (
              <span className="shrink-0 rounded-md bg-amber-500/12 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                No website
              </span>
            )}
          </span>
          <span className="mt-0.5 block truncate text-[13px] text-muted-foreground">
            {where || pretty(l.category)}
          </span>
        </span>
        <span className="mt-1 flex shrink-0 gap-1.5 text-muted-foreground" aria-label="Contact details">
          {l.phone && <Phone className="size-3.5" aria-label="phone" />}
          {l.email && <Mail className="size-3.5" aria-label="email" />}
          {l.website && <Globe className="size-3.5" aria-label="website" />}
          {l.facebook && <FacebookIcon className="size-3.5" />}
          {l.instagram && <InstagramIcon className="size-3.5" />}
        </span>
      </button>

      {selected && (
        <div className="space-y-3 px-4 pb-4 pl-16">
          <div className="flex flex-wrap gap-2">
            {phones[0] && (
              <Button size="lg" className="rounded-lg" render={<a href={telHref(phones[0])} />} nativeButton={false}>
                <Phone /> Call
              </Button>
            )}
            {l.website && (
              <Button
                size="lg"
                variant="outline"
                className="rounded-lg"
                render={<a href={websiteHref(l.website)} target="_blank" rel="noopener noreferrer" />}
                nativeButton={false}
              >
                <Globe /> Website
              </Button>
            )}
            <Button
              size="lg"
              variant="outline"
              className="rounded-lg"
              render={
                <a
                  href={`https://www.google.com/maps/dir/?api=1&destination=${l.lat},${l.lon}`}
                  target="_blank"
                  rel="noopener noreferrer"
                />
              }
              nativeButton={false}
            >
              <Navigation /> Directions
            </Button>
          </div>

          <dl className="space-y-1.5 text-sm">
            {phones.map((p) => (
              <Detail key={p} icon={<Phone />} copy={p}>
                <a href={telHref(p)} className="hover:underline">
                  {p}
                </a>
              </Detail>
            ))}
            {l.email &&
              l.email.split("; ").map((e) => (
                <Detail key={e} icon={<Mail />} copy={e}>
                  <a href={`mailto:${e}`} className="break-all hover:underline">
                    {e}
                  </a>
                </Detail>
              ))}
            {l.website && (
              <Detail icon={<Globe />} copy={l.website}>
                <a href={websiteHref(l.website)} target="_blank" rel="noopener noreferrer" className="break-all hover:underline">
                  {l.website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
                </a>
              </Detail>
            )}
            {l.facebook && (
              <Detail icon={<FacebookIcon />}>
                <a href={socialHref(l.facebook, "facebook")} target="_blank" rel="noopener noreferrer" className="hover:underline">
                  Facebook page
                </a>
              </Detail>
            )}
            {l.instagram && (
              <Detail icon={<InstagramIcon />}>
                <a href={socialHref(l.instagram, "instagram")} target="_blank" rel="noopener noreferrer" className="hover:underline">
                  Instagram
                </a>
              </Detail>
            )}
            {where && <Detail icon={<MapPin />}>{where}</Detail>}
            {l.openingHours && (
              <Detail icon={<Clock />}>
                <span className="font-mono text-[13px]">{l.openingHours}</span>
              </Detail>
            )}
          </dl>

          <a
            href={l.osm}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground hover:underline"
          >
            Wrong or missing details? Fix them on OpenStreetMap <ExternalLink className="size-3" />
          </a>
        </div>
      )}
    </li>
  );
}

function Detail({ icon, children, copy }: { icon: React.ReactNode; children: React.ReactNode; copy?: string }) {
  return (
    <div className="group flex items-start gap-2.5">
      <dt className="mt-0.5 text-muted-foreground [&_svg]:size-4">{icon}</dt>
      <dd className="min-w-0 flex-1">{children}</dd>
      {copy && (
        <button
          type="button"
          aria-label={`Copy ${copy}`}
          onClick={async () => {
            if (await copyText(copy)) toast.success("Copied");
            else toast.error("Couldn't copy. Select the text instead.");
          }}
          className="rounded p-0.5 text-muted-foreground opacity-60 hover:bg-muted hover:opacity-100 group-hover:opacity-100"
        >
          <Copy className="size-3.5" />
        </button>
      )}
    </div>
  );
}
