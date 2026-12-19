import { Skeleton } from "@/components/motion";
import PageContainer from "../../../_components/PageContainer";

/** Complaint detail loading screen: same two-column layout as the page. */
export default function Loading() {
  return (
    <PageContainer className="py-8 sm:py-10 lg:py-12">
      <div role="status" aria-busy="true" className="flex flex-col gap-8">
        <div className="flex flex-col gap-5">
          <Skeleton className="h-4 w-40" />
          <div className="flex items-start gap-4">
            <Skeleton className="h-14 w-14 shrink-0 rounded-2xl" />
            <div className="flex flex-1 flex-col gap-3">
              <Skeleton className="h-9 w-2/3 max-w-md" />
              <Skeleton className="h-4 w-1/2 max-w-sm" />
            </div>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_24rem] xl:gap-8">
          <div className="flex flex-col gap-6">
            <Skeleton className="aspect-video w-full rounded-2xl" />
            <Skeleton variant="card" className="h-40" />
            <Skeleton variant="card" className="h-32" />
          </div>
          <div className="flex flex-col gap-4">
            <Skeleton variant="card" className="h-72" />
            <Skeleton variant="card" className="h-40" />
            <Skeleton variant="card" className="h-36" />
          </div>
        </div>
        <span className="sr-only">Loading...</span>
      </div>
    </PageContainer>
  );
}
