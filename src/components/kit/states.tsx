import { AlertCircle, Inbox, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="mx-auto mt-6 flex max-w-xl flex-col items-center gap-3 rounded-xl border border-red-200 bg-card px-6 py-10 text-center shadow-sm">
      <span className="flex size-10 items-center justify-center rounded-full bg-red-50 text-red-700">
        <AlertCircle className="size-5" aria-hidden />
      </span>
      <div>
        <p className="text-sm font-semibold text-foreground">This view could not be loaded</p>
        <p className="mt-1 text-sm text-muted-foreground">{message}</p>
      </div>
      <p className="text-xs text-muted-foreground">No figures are shown until the data for the selected filters loads, so nothing on screen can be out of date.</p>
      {onRetry ? (
        <Button size="sm" onClick={onRetry}>
          <RotateCw className="size-3.5" /> Retry
        </Button>
      ) : null}
    </div>
  );
}

export function EmptyState({ title, detail, action }: { title: string; detail?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed bg-[var(--surface-subtle)] px-6 py-10 text-center">
      <span className="flex size-9 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Inbox className="size-4.5" aria-hidden />
      </span>
      <p className="text-sm font-medium">{title}</p>
      {detail ? <p className="max-w-md text-sm text-muted-foreground">{detail}</p> : null}
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}

/** Loading placeholder shaped like a module page: header, filters, KPI groups, two panels, a table. */
export function PageSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading">
      <span className="sr-only" role="status">Loading…</span>
      <div className="space-y-2">
        <Skeleton className="h-7 w-64" />
        <Skeleton className="h-4 w-full max-w-xl" />
      </div>
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-8 w-36" />
        ))}
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-32 rounded-xl" />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-20 rounded-xl" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Skeleton className="h-72 rounded-xl lg:col-span-2" />
        <Skeleton className="h-72 rounded-xl" />
      </div>
      <Skeleton className="h-80 rounded-xl" />
    </div>
  );
}

export function InlineLoading({ label = "Updating…" }: { label?: string }) {
  return (
    <span className="inline-flex h-8 items-center gap-1.5 self-end text-xs text-muted-foreground" role="status">
      <RotateCw className="size-3 animate-spin" /> {label}
    </span>
  );
}
