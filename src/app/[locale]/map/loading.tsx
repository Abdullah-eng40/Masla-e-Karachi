import { Skeleton } from "@/components/motion";
import PageContainer from "../../_components/PageContainer";

/** Map loading screen: header, filter bar, map frame and list column. */
export default function Loading() {
  return (
    <div role="status" aria-busy="true">
      <section className="border-b border-white/8">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-9 sm:px-6 sm:py-11 lg:px-8">
          <Skeleton className="h-7 w-28 rounded-full" />
          <Skeleton className="h-10 w-1/2 max-w-sm" />
          <Skeleton className="h-4 w-full max-w-xl" />
        </div>
      </section>

      <PageContainer className="py-6 sm:py-8">
        <div className="card-surface mb-4 flex flex-col gap-4 p-4 sm:p-5">
          <div className="flex gap-2 overflow-hidden">
            {[24, 28, 32, 28, 28].map((w, i) => (
              <Skeleton key={i} className="h-10 shrink-0 rounded-full" style={{ width: `${w * 4}px` }} />
            ))}
          </div>
          <div className="flex gap-2 overflow-hidden">
            {[16, 24, 24, 20, 28, 20].map((w, i) => (
              <Skeleton key={i} className="h-10 shrink-0 rounded-full" style={{ width: `${w * 4}px` }} />
            ))}
          </div>
        </div>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_24rem]">
          <Skeleton className="h-[58vh] min-h-[420px] w-full rounded-2xl lg:h-[72vh]" />
          <Skeleton variant="card" className="hidden h-[72vh] min-h-[520px] lg:block" />
        </div>
        <span className="sr-only">Loading...</span>
      </PageContainer>
    </div>
  );
}
