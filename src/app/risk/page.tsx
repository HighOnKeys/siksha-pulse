import { Suspense } from "react";
import type { Metadata } from "next";
import { RiskViewClient } from "@/components/views/risk";
import { PageSkeleton } from "@/components/kit/states";

export const metadata: Metadata = { title: "Risk & Gap Engine" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <RiskViewClient />
    </Suspense>
  );
}
