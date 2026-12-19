import { Skeleton } from "@/components/motion";
import PageContainer from "../../_components/PageContainer";

/** Success Stories loading screen: same layout as the page (hero, summary, featured story, card grid). */
export default function Loading() {
  return (
    <div role="status" aria-busy="true">
      <section className="border-b border-white/8">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-9 sm:px-6 sm:py-11 lg:px-8">
          <Skeleton className="h-7 w-36 rounded-full" />
          <Skeleton className="h-10 w-1/2 max-w-sm" />
          <Skeleton className="h-4 w-full max-w-xs" />
        </div>
      </section>

      <PageContainer className="py-8 sm:py-10 lg:py-12">
        <div className="mb-8 grid gap-3 sm:grid-cols-3 sm:gap-4">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="card-surface flex items-center gap-4 p-4 sm:p-5">
              <Skeleton variant="circle" className="h-11 w-11 shrink-0 rounded-xl" />
              <div className="flex-1">
                <Skeleton className="h-7 w-16" />
                <Skeleton className="mt-3 h-3 w-24" />
              </div>
            </div>
          ))}
        </div>

        <div className="card-surface mb-6 grid overflow-hidden lg:grid-cols-[1.35fr_1fr]">
          <div className="grid grid-cols-2 gap-px bg-line">
            <Skeleton className="aspect-[4/3] w-full rounded-none" />
            <Skeleton className="aspect-[4/3] w-full rounded-none" />
          </div>
          <div className="flex flex-col justify-center gap-4 p-6 sm:p-8">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-7 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-6 w-40 rounded-full" />
          </div>
        </div>

        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <li key={i} className="card-surface overflow-hidden">
              <div className="grid grid-cols-2 gap-px bg-line">
                <Skeleton className="aspect-[4/3] w-full rounded-none" />
                <Skeleton className="aspect-[4/3] w-full rounded-none" />
              </div>
              <div className="flex flex-col gap-3 p-4">
                <div className="flex items-center gap-2">
                  <Skeleton variant="circle" className="h-8 w-8 rounded-lg" />
                  <Skeleton className="h-4 w-1/2" />
                </div>
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="mt-2 h-5 w-32 rounded-full" />
              </div>
            </li>
          ))}
        </ul>
        <span className="sr-only">Loading...</span>
      </PageContainer>
    </div>
  );
}
