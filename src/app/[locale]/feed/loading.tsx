import { Skeleton } from "@/components/motion";
import PageContainer from "../../_components/PageContainer";

/** Feed loading screen: same layout as the page (header, toolbar, results bar, card grid). */
export default function Loading() {
  return (
    <div role="status" aria-busy="true">
      <section className="border-b border-white/8">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
          <Skeleton className="h-7 w-36 rounded-full" />
          <Skeleton className="h-11 w-3/4 max-w-md" />
          <Skeleton className="h-4 w-full max-w-xl" />
          <Skeleton className="h-4 w-2/3 max-w-sm" />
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
          <div className="flex gap-2 overflow-hidden">
            {[16, 24, 28, 32].map((w, i) => (
              <Skeleton key={i} className="h-10 shrink-0 rounded-full" style={{ width: `${w * 4}px` }} />
            ))}
          </div>
        </div>

        <div className="mb-5 flex items-center justify-between gap-3">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-11 w-56 rounded-xl" />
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
