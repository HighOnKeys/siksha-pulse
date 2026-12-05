import { Suspense } from "react";
import { OverviewView } from "@/components/views/overview";
import { PageSkeleton } from "@/components/kit/states";

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <OverviewView />
    </Suspense>
  );
}
