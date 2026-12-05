import { AlertTriangle, FlaskConical, Info } from "lucide-react";
import { cn } from "@/lib/utils";

export function PageHeader({ title, description, actions, eyebrow }: { title: string; description?: React.ReactNode; actions?: React.ReactNode; eyebrow?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-4 pb-5 xl:flex-row xl:items-end xl:justify-between">
      <div className="min-w-0">
        {eyebrow ? <div className="mb-1 text-xs font-medium text-primary">{eyebrow}</div> : null}
        <h1 className="text-[22px] leading-tight font-semibold tracking-tight text-foreground md:text-2xl">{title}</h1>
        {description ? <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="no-print flex flex-wrap items-end gap-2 xl:shrink-0 xl:justify-end">{actions}</div> : null}
    </div>
  );
}

export function Section({
  title,
  description,
  actions,
  children,
  className,
  bodyClassName,
  id,
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  id?: string;
}) {
  return (
    <section id={id} className={cn("print-break min-w-0 rounded-xl border bg-card shadow-[0_1px_2px_rgba(15,27,45,0.04)]", className)}>
      {title || actions ? (
        <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-b px-4 py-3 md:px-5">
          <div className="min-w-0">
            {title ? <h2 className="text-[14.5px] font-semibold tracking-tight text-foreground">{title}</h2> : null}
            {description ? <p className="mt-0.5 max-w-3xl text-xs leading-relaxed text-muted-foreground">{description}</p> : null}
          </div>
          {actions ? <div className="no-print flex flex-wrap items-center gap-2">{actions}</div> : null}
        </header>
      ) : null}
      <div className={cn("p-4 md:p-5", bodyClassName)}>{children}</div>
    </section>
  );
}

const NOTICE = {
  info: { cls: "border-sky-200 bg-sky-50 text-sky-900", Icon: Info, icon: "text-sky-600" },
  warning: { cls: "border-amber-200 bg-amber-50 text-amber-900", Icon: AlertTriangle, icon: "text-amber-600" },
  synthetic: { cls: "border-amber-200/80 bg-amber-50/70 text-amber-900", Icon: FlaskConical, icon: "text-amber-600" },
} as const;

export function Notice({ tone = "info", children, className }: { tone?: "info" | "warning" | "synthetic"; children: React.ReactNode; className?: string }) {
  const { cls, Icon, icon } = NOTICE[tone];
  return (
    <div className={cn("flex gap-2.5 rounded-lg border px-3 py-2.5 text-xs leading-relaxed", cls, className)}>
      <Icon className={cn("mt-px size-3.5 shrink-0", icon)} aria-hidden />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
