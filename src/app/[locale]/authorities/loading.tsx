import { Skeleton } from "@/components/motion";
import PageContainer from "../../_components/PageContainer";

/** Authorities loading screen: same layout as the page (hero, toolbar, card grid). */
export default function Loading() {
  return (
    <div role="status" aria-busy="true">
      <section className="border-b border-white/8">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-9 sm:px-6 sm:py-11 lg:px-8">
          <Skeleton className="h-7 w-28 rounded-full" />
          <Skeleton className="h-10 w-1/2 max-w-xs" />
          <Skeleton className="h-4 w-full max-w-sm" />
        </div>
      </section>

      <PageContainer className="py-8 sm:py-10 lg:py-12">
        <div className="card-surface mb-6 flex flex-col gap-4 p-4 sm:p-5">
          <Skeleton className="h-11 w-full rounded-xl sm:max-w-md" />
          <div className="flex gap-2 overflow-hidden">
            {[20, 28, 24, 24, 28, 20].map((w, i) => (
              <Skeleton key={i} className="h-10 shrink-0 rounded-full" style={{ width: `${w * 4}px` }} />
            ))}
          </div>
        </div>

        <Skeleton className="mb-5 h-4 w-28" />

        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <li key={i} className="card-surface flex flex-col gap-5 p-5">
              <div className="flex items-start gap-3.5">
                <Skeleton className="h-12 w-12 shrink-0 rounded-xl" />
                <div className="flex-1">
                  <Skeleton className="h-5 w-1/3" />
                  <Skeleton className="mt-3 h-4 w-3/4" />
                </div>
              </div>
              <div className="flex gap-2">
                <Skeleton className="h-7 w-24 rounded-full" />
                <Skeleton className="h-7 w-20 rounded-full" />
              </div>
              <div className="flex flex-col gap-3 border-t border-line/60 pt-4">
                <Skeleton className="h-1.5 rounded-full" />
                <div className="grid grid-cols-3 gap-3">
                  <Skeleton className="h-9" />
                  <Skeleton className="h-9" />
                  <Skeleton className="h-9" />
                </div>
              </div>
            </li>
          ))}
        </ul>
        <span className="sr-only">Loading...</span>
      </PageContainer>
    </div>
  );
}
