"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Activity, BarChart3, Bot, ClipboardList, Database, FileText, Gauge, Menu, ShieldAlert } from "lucide-react";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { useApi } from "@/lib/client/use-api";
import { monthLabel } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export const NAV = [
  { href: "/", label: "Executive Overview", short: "Overview", icon: Gauge },
  { href: "/program", label: "Program Intelligence", short: "Program", icon: BarChart3 },
  { href: "/risk", label: "Risk & Gap Engine", short: "Risk & Gaps", icon: ShieldAlert },
  { href: "/review", label: "Review Center", short: "Review", icon: ClipboardList },
  { href: "/grants", label: "Grant Reporting", short: "Grants", icon: FileText },
  { href: "/assistant", label: "Program Assistant", short: "Assistant", icon: Bot },
  { href: "/data", label: "Data & Methodology", short: "Data", icon: Database },
] as const;

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const sp = useSearchParams();
  const month = sp.get("month");
  return (
    <nav aria-label="Main" className="flex flex-col gap-0.5">
      {NAV.map((item) => {
        const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
        const href = month && item.href !== "/data" ? `${item.href}?month=${month}` : item.href;
        return (
          <Link
            key={item.href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors",
              active ? "bg-sidebar-accent font-medium text-white" : "text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-white",
            )}
          >
            <item.icon className={cn("size-4 shrink-0", active ? "text-sidebar-primary" : "opacity-80")} aria-hidden />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

function Brand() {
  return (
    <Link href="/" className="flex items-center gap-2.5 px-2.5">
      <span className="flex size-8 items-center justify-center rounded-md bg-sidebar-primary text-sidebar-primary-foreground">
        <Activity className="size-4.5" aria-hidden />
      </span>
      <span className="leading-tight">
        <span className="block text-sm font-semibold text-white">SikshaPulse</span>
        <span className="block text-[10.5px] text-sidebar-foreground/80">PBL Program Intelligence &amp; Grant Reporting</span>
      </span>
    </Link>
  );
}

function SidebarFooter() {
  return (
    <div className="mt-auto space-y-2 px-2.5 text-[11px] leading-relaxed text-sidebar-foreground/70">
      <p className="rounded-md border border-sidebar-border p-2">
        All schools, districts, donors, budgets and media in this application are <strong className="text-sidebar-foreground">synthetic assessment data</strong>.
      </p>
    </div>
  );
}

interface AIStatus {
  enabled: boolean;
  provider: string;
  model: string | null;
  reason: string;
}

function AIStatusBadge() {
  const { data } = useApi<AIStatus>("/api/ai/status");
  if (!data) return null;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button type="button" data-testid="ai-status" className={cn("inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium ring-1 ring-inset", data.enabled ? "bg-teal-50 text-teal-800 ring-teal-200" : "bg-slate-100 text-slate-700 ring-slate-200")}>
            <span className={cn("size-1.5 rounded-full", data.enabled ? "bg-teal-500" : "bg-slate-400")} aria-hidden />
            {data.enabled ? `AI: ${data.provider}` : "AI off · deterministic"}
          </button>
        }
      />
      <TooltipContent className="max-w-xs text-xs">
        {data.reason} {data.model ? `Model: ${data.model}.` : ""} Metrics, risk classifications and grant facts never depend on AI.
      </TooltipContent>
    </Tooltip>
  );
}

function HeaderTitle() {
  const pathname = usePathname();
  const sp = useSearchParams();
  const item = [...NAV].reverse().find((n) => (n.href === "/" ? pathname === "/" : pathname.startsWith(n.href)));
  const month = sp.get("month");
  return (
    <div className="min-w-0">
      <div className="truncate text-xs text-muted-foreground">
        <span>SikshaPulse</span>
        <span aria-hidden> / </span>
        <span className="text-foreground">{item?.label ?? ""}</span>
      </div>
      <div className="truncate text-[11px] text-muted-foreground">
        Reporting period Jul–Sep 2025{month ? ` · viewing ${monthLabel(month)}` : ""}
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex min-h-screen">
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-60 flex-col gap-6 bg-sidebar py-4 lg:flex">
        <Brand />
        <Suspense>
          <NavLinks />
        </Suspense>
        <SidebarFooter />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col lg:pl-60">
        <header className="no-print sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-card/95 px-4 backdrop-blur md:px-6">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger render={<Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open navigation" />}>
              <Menu className="size-5" />
            </SheetTrigger>
            <SheetContent side="left" className="w-64 gap-6 border-none bg-sidebar p-0 py-4">
              <SheetTitle className="sr-only">Navigation</SheetTitle>
              <Brand />
              <Suspense>
                <NavLinks onNavigate={() => setOpen(false)} />
              </Suspense>
              <SidebarFooter />
            </SheetContent>
          </Sheet>
          <Suspense fallback={<div className="h-8" />}>
            <HeaderTitle />
          </Suspense>
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden rounded-md bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800 ring-1 ring-amber-200 ring-inset sm:inline">Synthetic data</span>
            <AIStatusBadge />
          </div>
        </header>
        <main className="print-full mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 md:px-6">{children}</main>
      </div>
    </div>
  );
}
