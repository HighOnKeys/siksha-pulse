import { Suspense } from "react";
import type { Metadata } from "next";
import { ReviewViewClient } from "@/components/views/review";
import { PageSkeleton } from "@/components/kit/states";

export const metadata: Metadata = { title: "Review Center" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ReviewViewClient />
    </Suspense>
  );
}
