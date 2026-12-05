import { Suspense } from "react";
import type { Metadata } from "next";
import { GrantsViewClient } from "@/components/views/grants";
import { PageSkeleton } from "@/components/kit/states";

export const metadata: Metadata = { title: "Grant Reporting" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <GrantsViewClient />
    </Suspense>
  );
}
