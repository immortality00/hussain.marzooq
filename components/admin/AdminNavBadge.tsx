"use client";

import { useAdminPreview } from "@/hooks/useAdminData";
import { groupBadge, navBadges } from "@/lib/client/nav-badges";
import { CountBadge, type CountBadgeVariant } from "./CountBadge";

/** A menu item's badge (`href`), or a menu group's on the phone's bottom bar (`hrefs`): nothing when nothing waits. */
export function AdminNavBadge({ href, hrefs, variant = "item" }: { href?: string; hrefs?: string[]; variant?: CountBadgeVariant }) {
  const preview = useAdminPreview();
  if (!preview) return null;
  const badges = navBadges(preview);
  const badge = href ? badges[href] : groupBadge(badges, hrefs ?? []);
  return badge ? <CountBadge {...badge} variant={variant} /> : null;
}
