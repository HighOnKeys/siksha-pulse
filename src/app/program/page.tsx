import { Suspense } from "react";
import type { Metadata } from "next";
import { ProgramViewClient } from "@/components/views/program";
import { PageSkeleton } from "@/components/kit/states";

export const metadata: Metadata = { title: "Program Intelligence" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ProgramViewClient />
    </Suspense>
  );
}
