import { Skeleton } from "@/components/motion";
import PageContainer from "../../../_components/PageContainer";

/** Helper profile loading screen: same layout as the page (hero, two counts, list of fixes). */
export default function Loading() {
  return (
    <div role="status" aria-busy="true">
      <section className="border-b border-white/8">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-9 sm:px-6 sm:py-11 lg:px-8">
          <Skeleton className="h-7 w-28 rounded-full" />
          <Skeleton className="h-10 w-1/2 max-w-sm" />
        </div>
      </section>

      <PageContainer className="py-8 sm:py-10 lg:py-12">
        <Skeleton className="mb-6 h-4 w-24" />
        <div className="mb-10 grid gap-3 sm:grid-cols-2 sm:gap-4">
          {Array.from({ length: 2 }, (_, i) => (
            <div key={i} className="card-surface flex items-center gap-4 p-4 sm:p-5">
              <Skeleton variant="circle" className="h-11 w-11 shrink-0 rounded-xl" />
              <div className="flex-1">
                <Skeleton className="h-7 w-16" />
                <Skeleton className="mt-3 h-3 w-32" />
              </div>
            </div>
          ))}
        </div>
        <Skeleton className="mb-5 h-7 w-44" />
        <ul className="grid gap-4 sm:grid-cols-2">
          {Array.from({ length: 4 }, (_, i) => (
            <li key={i} className="card-surface p-4 sm:p-5">
              <Skeleton className="h-5 w-1/2" />
              <Skeleton className="mt-3 h-4 w-full" />
              <Skeleton className="mt-3 h-3 w-1/3" />
            </li>
          ))}
        </ul>
        <span className="sr-only">Loading...</span>
      </PageContainer>
    </div>
  );
}
