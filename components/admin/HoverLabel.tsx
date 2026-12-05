import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The name of an icon-only control, shown beside it on hover (after a short wait) and on keyboard focus — the same
 * words as the control's own `aria-label`, which screen readers keep reading. `side`: where it shows, so it stays inside
 * the card around it — the top by default; below a control at the screen's top; left of one at a row's end; right of
 * one at a row's start. `className` places the pair.
 */
export function HoverLabel({
  label,
  side = "top",
  className,
  children,
}: {
  label: string;
  side?: "top" | "bottom" | "left" | "right";
  className?: string;
  children: ReactNode;
}) {
  return (
    <span className={cn("hm-tip", className)} data-tip-side={side}>
      {children}
      <span className="hm-tip-label" aria-hidden="true">
        {label}
      </span>
    </span>
  );
}
