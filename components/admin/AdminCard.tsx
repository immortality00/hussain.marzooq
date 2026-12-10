"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { FOCUS_ATTRIBUTE } from "@/lib/client/list-return";
import { PlaceBadge, targetedProps, usePlace } from "@/components/admin/alerts/place";

/**
 * A titled admin section: the dashboard's cards, the Collections page's sections. `focusId` is what an alert's link
 * opens (`?focus=`, brought into view by hooks/useRevealFocus.ts and outlined while the address points at it); on a
 * page that shows alerts' places (AlertPlaceProvider) the unread alerts about the card show as a badge at the end of
 * its title row, as on every row. `badge` is a count of the card's own beside its title; `action` sits at the end of
 * the title row — a button, or a short state ("All clear.") when the card has nothing below its title.
 */
export function AdminCard({
  title,
  badge,
  action,
  focusId,
  className,
  children,
}: {
  title: string;
  badge?: ReactNode;
  action?: ReactNode;
  focusId?: string;
  className?: string;
  children?: ReactNode;
}) {
  const { page, targeted } = usePlace(focusId);
  const placeBadge = page && focusId ? <PlaceBadge page={page} row={focusId} /> : null;
  return (
    <section
      {...(focusId ? { [FOCUS_ATTRIBUTE]: focusId } : {})}
      {...targetedProps(targeted)}
      className={cn("hm-glass-card overflow-hidden rounded-2xl border", className)}
    >
      <div className={cn("flex min-h-10 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-5 py-1.5", children ? "border-b" : null)}>
        <div className="flex items-center gap-2">
          <h2 className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">{title}</h2>
          {badge}
        </div>
        {placeBadge || action ? (
          <div className="ml-auto flex items-center gap-2">
            {placeBadge}
            {action}
          </div>
        ) : null}
      </div>
      {children}
    </section>
  );
}
