import { Skeleton } from "@/components/motion";
import PageContainer from "../../../_components/PageContainer";

/** Area loading screen: same layout as the page (hero, summary tiles, toolbar, card grid). */
export default function Loading() {
  return (
    <div role="status" aria-busy="true">
      <section className="border-b border-white/8">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-9 sm:px-6 sm:py-11 lg:px-8">
          <Skeleton className="h-7 w-32 rounded-full" />
          <Skeleton className="h-10 w-2/3 max-w-sm" />
          <Skeleton className="h-4 w-full max-w-xl" />
        </div>
      </section>

      <PageContainer className="py-8 sm:py-10 lg:py-12">
        <div className="mb-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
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

        <div className="mb-8 grid gap-4 lg:grid-cols-2">
          <div className="card-surface flex flex-col gap-4 p-5 sm:p-6">
            <Skeleton className="h-5 w-40" />
            {[90, 70, 55, 40, 30].map((w, i) => (
              <div key={i} className="flex flex-col gap-2">
                <Skeleton className="h-3 w-1/3" />
                <Skeleton className="h-2 rounded-full" style={{ width: `${w}%` }} />
              </div>
            ))}
          </div>
          <div className="card-surface flex flex-col gap-4 p-5 sm:p-6">
            <Skeleton className="h-5 w-36" />
            <Skeleton variant="image" className="aspect-[5/3]" />
          </div>
        </div>

        <div className="card-surface mb-6 flex flex-col gap-4 p-4 sm:p-5">
          <div className="flex gap-2 overflow-hidden">
            {[20, 28, 24, 24, 28, 20].map((w, i) => (
              <Skeleton key={i} className="h-10 shrink-0 rounded-full" style={{ width: `${w * 4}px` }} />
            ))}
          </div>
          <div className="flex gap-2 overflow-hidden">
            {[16, 24, 28, 32].map((w, i) => (
              <Skeleton key={i} className="h-10 shrink-0 rounded-full" style={{ width: `${w * 4}px` }} />
            ))}
          </div>
        </div>

        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <li key={i} className="card-surface overflow-hidden">
              <Skeleton className="aspect-[16/10] w-full rounded-none" />
              <div className="flex flex-col gap-3 p-4">
                <div className="flex items-center gap-2">
                  <Skeleton variant="circle" className="h-8 w-8 rounded-lg" />
                  <Skeleton className="h-4 w-1/2" />
                </div>
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="mt-2 h-3 w-full" />
              </div>
            </li>
          ))}
        </ul>
        <span className="sr-only">Loading...</span>
      </PageContainer>
    </div>
  );
}
