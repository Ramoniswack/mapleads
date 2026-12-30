import { Suspense } from "react";
import { Finder } from "./finder";

export default function Page() {
  return (
    <Suspense fallback={<Skeleton />}>
      <Finder />
    </Suspense>
  );
}

function Skeleton() {
  return (
    <div className="flex h-full" aria-hidden>
      <div className="w-full space-y-3 p-4 lg:w-[440px] lg:border-r">
        <div className="h-8 w-36 animate-pulse rounded-md bg-muted" />
        <div className="h-28 animate-pulse rounded-2xl bg-muted" />
        <div className="h-16 animate-pulse rounded-xl bg-muted" />
        <div className="h-16 animate-pulse rounded-xl bg-muted" />
      </div>
      <div className="hidden flex-1 animate-pulse bg-muted lg:block" />
    </div>
  );
}
