import { RollingNumber } from "@/components/shared/RollingNumber";
import type { AlertSeverity } from "@/lib/alerts";
import { cn } from "@/lib/utils";

const TONE: Record<AlertSeverity, string> = {
  serious: "bg-destructive text-white",
  warning: "bg-amber-500 text-black",
  news: "bg-foreground text-background",
};

const SHAPE = {
  item: "inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 font-mono text-[11px] font-semibold leading-none",
  tab: "absolute left-1/2 top-2 ml-2 inline-flex min-w-4 items-center justify-center rounded-full px-1 font-mono text-[10px] font-semibold leading-none",
  rail: "inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 font-mono text-[11px] font-semibold leading-none shadow-[0_0_0_2px_rgb(0_0_0/0.28)]",
};

export type CountBadgeVariant = keyof typeof SHAPE;

/** How many things wait, coloured by the most serious of them — on a menu item, and on the page where they are.
 * `label` is what a screen reader hears ("2 unread"). */
export function CountBadge({
  count,
  severity,
  label,
  variant = "item",
}: {
  count: number;
  severity: AlertSeverity;
  label: string;
  variant?: CountBadgeVariant;
}) {
  return (
    <span className={cn(SHAPE[variant], TONE[severity])}>
      <span aria-hidden="true">{count > 99 ? "99+" : <RollingNumber value={count} />}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}
