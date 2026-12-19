import { Skeleton } from "@/components/motion";
import PageContainer from "../../../_components/PageContainer";

/** Authority detail loading screen: same layout as the page (hero, performance tiles, card grid). */
export default function Loading() {
  return (
    <div role="status" aria-busy="true">
      <section className="border-b border-white/8">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-9 sm:px-6 sm:py-11 lg:px-8">
          <Skeleton className="h-4 w-32" />
          <div className="flex items-center gap-4">
            <Skeleton className="h-16 w-16 shrink-0 rounded-2xl" />
            <Skeleton className="h-8 w-40 rounded-full" />
          </div>
          <Skeleton className="h-10 w-2/3 max-w-lg" />
          <div className="flex gap-2">
            <Skeleton className="h-8 w-28 rounded-full" />
            <Skeleton className="h-8 w-24 rounded-full" />
          </div>
        </div>
      </section>

      <PageContainer className="py-8 sm:py-10 lg:py-12">
        <Skeleton className="mb-5 h-7 w-40" />
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-6">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="card-surface flex flex-col gap-3 p-4 sm:p-5">
              <Skeleton className="h-10 w-10 rounded-xl" />
              <Skeleton className="h-7 w-14" />
              <Skeleton className="h-3 w-20" />
            </div>
          ))}
        </div>
        <div className="mb-12 grid gap-4 lg:grid-cols-2">
          <Skeleton variant="card" className="h-32" />
          <Skeleton variant="card" className="h-32" />
        </div>

        <Skeleton className="mb-5 h-7 w-64" />
        <div className="card-surface mb-6 flex flex-col gap-4 p-4 sm:p-5">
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
