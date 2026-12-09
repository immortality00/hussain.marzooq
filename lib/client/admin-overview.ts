import type { AdminSnapshot } from "@/lib/server/admin-snapshot";
import { ADMIN_ACTIVE_INQUIRY_LIMIT } from "@/lib/admin-data";
import { alertCounts, countsByPage, countsBySource, type AlertCounts, type AlertPage, type AlertSource } from "@/lib/alerts";
import { hiddenPageCount } from "@/app/admin/(protected)/pages/lib/rows";

/** The menu's badges and the dashboard's numbers, by the one rule: the unread alerts — all of them, those about each
 * page, and those of each kind. Counts only, so they can be kept on the phone. */
export type AlertAttention = {
  all: AlertCounts;
  pages: Partial<Record<AlertPage, AlertCounts>>;
  sources: Partial<Record<AlertSource, AlertCounts>>;
};

export type AdminPreview = Pick<AdminSnapshot, "dashboard" | "push"> & { alerts: AlertAttention };

const CLOSED_INQUIRY = new Set(["resolved", "rejected"]);

export function alertAttentionOf(data: AdminSnapshot): AlertAttention {
  return { all: alertCounts(data.alerts.open), pages: countsByPage(data.alerts.open), sources: countsBySource(data.alerts.open) };
}

export function overviewOf(data: AdminSnapshot): AdminPreview {
  const { stats } = data.dashboard;
  const open = data.inquiries.filter((item) => !item.isArchived && !item.suspectedSpam);
  const inquiries =
    open.length < ADMIN_ACTIVE_INQUIRY_LIMIT ? { active: open.filter((item) => !CLOSED_INQUIRY.has(item.status)).length } : stats.inquiries;

  return {
    dashboard: {
      stats: {
        ...stats,
        testimonials: { total: data.testimonials.filter((item) => !item.suspectedSpam).length },
        inquiries,
        people: data.people.length,
        services: data.services.length,
        privateGalleries: data.galleries.length,
      },
      hidden: hiddenPageCount(data.pages.settings),
    },
    push: data.push,
    alerts: alertAttentionOf(data),
  };
}
