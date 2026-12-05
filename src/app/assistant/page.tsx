import { Suspense } from "react";
import type { Metadata } from "next";
import { AssistantViewClient } from "@/components/views/assistant";
import { PageSkeleton } from "@/components/kit/states";

export const metadata: Metadata = { title: "Program Assistant" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AssistantViewClient />
    </Suspense>
  );
}
