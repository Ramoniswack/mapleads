export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-semibold tracking-tight ${className}`}>
      <svg viewBox="0 0 64 64" className="size-7" aria-hidden>
        <rect width="64" height="64" rx="14" className="fill-primary" />
        <path
          d="M32 12c-8.3 0-15 6.5-15 14.6C17 37.5 32 52 32 52s15-14.5 15-25.4C47 18.5 40.3 12 32 12z"
          className="fill-primary-foreground"
        />
        <path d="M25.5 23h13M25.5 28h13M25.5 33h8" className="stroke-primary" strokeWidth="3" strokeLinecap="round" />
      </svg>
      <span className="text-[17px]">mapleads</span>
    </span>
  );
}
