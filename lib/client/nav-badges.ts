import { countSeverity, totalOf, type AlertSeverity } from "@/lib/alerts";
import type { AdminPreview } from "./admin-overview";

// Each menu item's badge, by the one rule: the unread alerts — the Alerts item counts all of them, every other item
// those about its page (an inquiry, a review, a wallet's row…), in the colour of the most serious. Opening an alert or
// the thing it is about takes it out of every badge at once. Counts only, from the numbers the phone keeps, so the
// badges show before the admin data has loaded.

export type NavBadge = { count: number; severity: AlertSeverity; label: string };

export function navBadges(preview: AdminPreview): Partial<Record<string, NavBadge>> {
  const { all, pages } = preview.alerts;
  const badges: Partial<Record<string, NavBadge>> = {};
  const put = (href: string, count: number, severity: AlertSeverity) => {
    if (count > 0) badges[href] = { count, severity, label: `${count} unread` };
  };
  put("/admin/alerts", totalOf(all), countSeverity(all));
  for (const [page, counts] of Object.entries(pages)) {
    if (counts) put(page, totalOf(counts), countSeverity(counts));
  }
  return badges;
}

const RANK: Record<AlertSeverity, number> = { serious: 0, warning: 1, news: 2 };

/** A menu group's badge (the phone's bottom bar): the most its items count — the Alerts item counts every unread alert,
 * so a group never adds the same alert twice — in the most serious colour among them. */
export function groupBadge(badges: Partial<Record<string, NavBadge>>, hrefs: string[]): NavBadge | null {
  const shown = hrefs.map((href) => badges[href]).filter((badge): badge is NavBadge => Boolean(badge));
  if (!shown.length) return null;
  const count = hrefs.includes("/admin/alerts") ? (badges["/admin/alerts"]?.count ?? 0) : shown.reduce((sum, badge) => sum + badge.count, 0);
  const severity = shown.reduce<AlertSeverity>((worst, badge) => (RANK[badge.severity] < RANK[worst] ? badge.severity : worst), "news");
  return { count, severity, label: `${count} unread` };
}
