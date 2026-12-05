"use client";

import { createContext, useContext, type ReactNode } from "react";
import { AdminLink } from "@/components/admin/AdminLink";
import { CountBadge } from "@/components/admin/CountBadge";
import { HoverLabel } from "@/components/admin/HoverLabel";
import { useAdminData } from "@/hooks/useAdminData";
import { adminAlertHref } from "@/lib/admin-links";
import { alertCounts, countSeverity, sortOpenAlerts, unreadAt, type AlertPage } from "@/lib/alerts";

// The admin page a screen's cards and rows belong to (ALERT_PAGES, lib/admin-links.ts), and the row or card an alert's
// link opened (`?focus=`), outlined for as long as the address points at it.
type PlaceContext = { page: AlertPage; focus: string };
const Place = createContext<PlaceContext | null>(null);

export function AlertPlaceProvider({ page, focus = "", children }: { page: AlertPage; focus?: string; children: ReactNode }) {
  return <Place.Provider value={{ page, focus }}>{children}</Place.Provider>;
}

/** The page a card or row is on, and whether an alert's link opened it. */
export function usePlace(row?: string): { page: AlertPage | null; targeted: boolean } {
  const place = useContext(Place);
  return { page: place?.page ?? null, targeted: Boolean(place && row && place.focus === row) };
}

/** The attributes of the row or card an alert's link opened: outlined (app/styles/list-return.css). */
export const targetedProps = (targeted: boolean) => (targeted ? { "data-focus-shown": "" } : {});

/**
 * The badge of a row or card: how many unread alerts are about it, in the colour of the most serious — the same badge
 * as the menu's, so a count can be followed from the menu to the row. Where the row opens on its own (an inquiry, a
 * review, a draft), opening it reads them; elsewhere (a wallet's row, the Security card) the badge opens the newest.
 */
export function PlaceBadge({ page, row, side = "left" }: { page: AlertPage; row: string; side?: "left" | "right" }) {
  const data = useAdminData();
  if (!data) return null;
  const unread = sortOpenAlerts(unreadAt(data.alerts.open, page, row));
  const newest = unread[0];
  if (!newest) return null;
  const label = unread.length === 1 ? `Unread alert: ${newest.title}` : `${unread.length} unread alerts, the newest: ${newest.title}`;
  const badge = <CountBadge count={unread.length} severity={countSeverity(alertCounts(unread))} label={label} />;
  if (newest.place?.opens) return badge;
  return (
    <HoverLabel label={newest.title} side={side}>
      <AdminLink href={adminAlertHref(newest.id)} aria-label={label} className="inline-flex rounded-full">
        {badge}
      </AdminLink>
    </HoverLabel>
  );
}
