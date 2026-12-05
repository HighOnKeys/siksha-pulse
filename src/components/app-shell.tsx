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
  { href: "/", label: "Executive Overview", short: "Overview", icon: Gauge, group: "Monitor" },
  { href: "/program", label: "Program Intelligence", short: "Program", icon: BarChart3, group: "Monitor" },
  { href: "/risk", label: "Risk & Gap Engine", short: "Risk & Gaps", icon: ShieldAlert, group: "Monitor" },
  { href: "/review", label: "Review Center", short: "Review", icon: ClipboardList, group: "Report" },
  { href: "/grants", label: "Grant Reporting", short: "Grants", icon: FileText, group: "Report" },
  { href: "/assistant", label: "Program Assistant", short: "Assistant", icon: Bot, group: "Explore" },
  { href: "/data", label: "Data & Methodology", short: "Data", icon: Database, group: "Explore" },
] as const;
const GROUPS = ["Monitor", "Report", "Explore"] as const;

const isActive = (href: string, pathname: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const sp = useSearchParams();
  const month = sp.get("month");
  return (
    <nav aria-label="Main" className="flex flex-col gap-5 px-3">
      {GROUPS.map((group) => (
        <div key={group}>
          <div className="mb-1.5 px-2.5 text-[10.5px] font-semibold tracking-[0.08em] text-sidebar-foreground/55 uppercase">{group}</div>
          <div className="flex flex-col gap-0.5">
            {NAV.filter((n) => n.group === group).map((item) => {
              const active = isActive(item.href, pathname);
              const href = month && item.href !== "/data" ? `${item.href}?month=${month}` : item.href;
              return (
                <Link
                  key={item.href}
                  href={href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex items-center gap-2.5 rounded-md px-2.5 py-[7px] text-[13.5px] transition-colors focus-visible:outline-2 focus-visible:outline-sidebar-ring",
                    active ? "bg-sidebar-accent font-medium text-white" : "text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-white",
                  )}
                >
                  {active ? <span className="absolute top-1.5 bottom-1.5 -left-3 w-[3px] rounded-r bg-sidebar-primary" aria-hidden /> : null}
                  <item.icon className={cn("size-4 shrink-0", active ? "text-sidebar-primary" : "opacity-75")} aria-hidden />
                  {item.label}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}

function Brand() {
  return (
    <Link href="/" className="mx-3 flex items-center gap-2.5 border-b border-sidebar-border px-2.5 pb-4">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground shadow-sm">
        <Activity className="size-4.5" aria-hidden />
      </span>
      <span className="leading-tight">
        <span className="block text-[15px] font-semibold tracking-tight text-white">SikshaPulse</span>
        <span className="block text-[11px] text-sidebar-foreground/75">PBL intelligence &amp; grant reporting</span>
      </span>
    </Link>
  );
}

function SidebarFooter() {
  return (
    <div className="mt-auto px-3 text-[11px] leading-relaxed text-sidebar-foreground/70">
      <p className="rounded-md border border-sidebar-border bg-sidebar-accent/40 p-2.5">
        <span className="mb-0.5 block font-semibold tracking-wide text-amber-200/90 uppercase">Synthetic data</span>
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
          <button type="button" data-testid="ai-status" className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap ring-1 ring-inset", data.enabled ? "bg-teal-50 text-teal-800 ring-teal-200" : "bg-slate-100 text-slate-700 ring-slate-200")}>
            <span className={cn("size-1.5 rounded-full", data.enabled ? "bg-teal-500" : "bg-slate-400")} aria-hidden />
            {data.enabled ? `AI: ${data.provider}` : (
              <>
                AI off<span className="hidden sm:inline"> · deterministic</span>
              </>
            )}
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
  const item = [...NAV].reverse().find((n) => isActive(n.href, pathname));
  const month = sp.get("month");
  return (
    <div className="flex min-w-0 items-center gap-3">
      <nav aria-label="Breadcrumb" className="min-w-0 truncate text-[13px]">
        <span className="text-muted-foreground">{item?.group ?? "SikshaPulse"}</span>
        <span aria-hidden className="mx-1.5 text-muted-foreground/60">/</span>
        <span className="font-medium text-foreground" aria-current="page">{item?.label ?? ""}</span>
      </nav>
      <span className="hidden shrink-0 rounded-full border bg-background px-2 py-0.5 text-[11px] text-muted-foreground tabular md:inline">
        Jul–Sep 2025{month ? ` · ${monthLabel(month, true)}` : ""}
      </span>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex min-h-screen">
      <a href="#main" className="sr-only z-50 rounded-md bg-card px-3 py-2 text-sm font-medium shadow focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
        Skip to content
      </a>
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-60 flex-col gap-5 overflow-y-auto bg-sidebar py-4 lg:flex">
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
            <SheetContent side="left" className="w-64 gap-5 overflow-y-auto border-none bg-sidebar p-0 py-4">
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
        <main id="main" tabIndex={-1} className="print-full mx-auto w-full max-w-[1440px] flex-1 px-4 pt-5 pb-12 outline-none md:px-6 md:pt-6">{children}</main>
      </div>
    </div>
  );
}
