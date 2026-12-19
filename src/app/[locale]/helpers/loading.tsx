import { Skeleton } from "@/components/motion";
import PageContainer from "../../_components/PageContainer";

/** Helpers ranking loading screen: same layout as the page (hero, note, filters, list). */
export default function Loading() {
  return (
    <div role="status" aria-busy="true">
      <section className="border-b border-white/8">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-9 sm:px-6 sm:py-11 lg:px-8">
          <Skeleton className="h-7 w-36 rounded-full" />
          <Skeleton className="h-10 w-1/2 max-w-sm" />
          <Skeleton className="h-4 w-full max-w-sm" />
        </div>
      </section>

      <PageContainer className="py-8 sm:py-10 lg:py-12">
        <Skeleton className="mb-8 h-14 w-full rounded-xl" />
        <div className="mb-8 flex items-center justify-between gap-3">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-11 w-72 max-w-full rounded-xl" />
        </div>
        <ul className="flex flex-col gap-3">
          {Array.from({ length: 5 }, (_, i) => (
            <li key={i} className="card-surface flex items-center gap-4 p-4 sm:p-5">
              <Skeleton variant="circle" className="h-10 w-10 shrink-0" />
              <div className="flex-1">
                <Skeleton className="h-4 w-1/3" />
                <Skeleton className="mt-3 h-3 w-1/2" />
              </div>
            </li>
          ))}
        </ul>
        <span className="sr-only">Loading...</span>
      </PageContainer>
    </div>
  );
}
