import { Skeleton } from "@/components/motion";
import PageContainer from "../../_components/PageContainer";

/** Rankings loading screen: same layout as the page (hero, period tabs, summary, podium, list). */
export default function Loading() {
  return (
    <div role="status" aria-busy="true">
      <section className="border-b border-white/8">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-9 sm:px-6 sm:py-11 lg:px-8">
          <Skeleton className="h-7 w-36 rounded-full" />
          <Skeleton className="h-10 w-2/3 max-w-md" />
          <Skeleton className="h-4 w-full max-w-sm" />
        </div>
      </section>

      <PageContainer className="py-8 sm:py-10 lg:py-12">
        <div className="mb-8 flex items-center justify-between gap-3">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-11 w-72 max-w-full rounded-xl" />
        </div>

        <div className="mb-10 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="card-surface flex items-center gap-4 p-4 sm:p-5">
              <Skeleton variant="circle" className="h-11 w-11 shrink-0 rounded-xl" />
              <div className="flex-1">
                <Skeleton className="h-7 w-16" />
                <Skeleton className="mt-3 h-3 w-24" />
              </div>
            </div>
          ))}
        </div>

        <Skeleton className="mb-5 h-7 w-44" />
        <div className="mb-12 grid items-end gap-4 md:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className={`card-surface flex flex-col gap-5 p-5 sm:p-6 ${i === 1 ? "md:order-2 md:pb-8 md:pt-9" : ""}`}>
              <Skeleton variant="circle" className="h-12 w-12" />
              <div className="flex flex-col gap-2">
                <Skeleton className="h-5 w-1/2" />
                <Skeleton className="h-4 w-3/4" />
              </div>
              <Skeleton className="h-9 w-24" />
              <Skeleton className="h-2 rounded-full" />
              <div className="grid grid-cols-3 gap-3 border-t border-line/60 pt-4">
                <Skeleton className="h-8" />
                <Skeleton className="h-8" />
                <Skeleton className="h-8" />
              </div>
            </div>
          ))}
        </div>

        <Skeleton className="mb-5 h-7 w-40" />
        <ul className="flex flex-col gap-3">
          {Array.from({ length: 5 }, (_, i) => (
            <li key={i} className="card-surface flex items-center gap-4 p-4 sm:p-5">
              <Skeleton variant="circle" className="h-10 w-10 shrink-0" />
              <div className="flex-1">
                <Skeleton className="h-4 w-1/3" />
                <Skeleton className="mt-3 h-2 w-full rounded-full" />
              </div>
            </li>
          ))}
        </ul>
        <span className="sr-only">Loading...</span>
      </PageContainer>
    </div>
  );
}
