import { Suspense } from "react";
import type { Metadata } from "next";
import { DataViewClient } from "@/components/views/data";
import { PageSkeleton } from "@/components/kit/states";

export const metadata: Metadata = { title: "Data & Methodology" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DataViewClient />
    </Suspense>
  );
}
