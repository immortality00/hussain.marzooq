import { describe, expect, test } from "vitest";
import type { AlertCounts, AlertPage } from "@/lib/alerts";
import type { AdminPreview } from "@/lib/client/admin-overview";
import { groupBadge, navBadges } from "@/lib/client/nav-badges";

// Each menu item's badge, by the one rule: the unread alerts — the Alerts item all of them, every other item those
// placed on its page — in the colour of the most serious.

type Counts = Partial<AlertCounts>;
const counts = (fields: Counts = {}): AlertCounts => ({ serious: 0, warning: 0, news: 0, ...fields });

function preview(all: Counts = {}, pages: Partial<Record<AlertPage, Counts>> = {}) {
  return {
    alerts: {
      all: counts(all),
      pages: Object.fromEntries(Object.entries(pages).map(([page, value]) => [page, counts(value)])),
    },
  } as unknown as AdminPreview;
}

describe("menu badges", () => {
  test("nothing unread, no badge anywhere", () => {
    expect(navBadges(preview())).toEqual({});
  });

  test("alerts: every unread one, red while any is serious, no colour for news alone", () => {
    expect(navBadges(preview({ serious: 1, news: 2 }))["/admin/alerts"]).toEqual({ count: 3, severity: "serious", label: "3 unread" });
    expect(navBadges(preview({ warning: 1 }))["/admin/alerts"]?.severity).toBe("warning");
    expect(navBadges(preview({ news: 4 }))["/admin/alerts"]?.severity).toBe("news");
  });

  test("a page's item counts the unread alerts placed on it, in their most serious colour", () => {
    const badges = navBadges(
      preview({ serious: 1, warning: 3, news: 1 }, { "/admin/nft": { serious: 1 }, "/admin/inquiries": { warning: 2 }, "/admin/blog": { news: 1 } })
    );
    expect(badges["/admin/nft"]).toEqual({ count: 1, severity: "serious", label: "1 unread" });
    expect(badges["/admin/inquiries"]).toEqual({ count: 2, severity: "warning", label: "2 unread" });
    expect(badges["/admin/blog"]).toMatchObject({ count: 1, severity: "news" });
    expect(badges["/admin/testimonials"]).toBeUndefined();
  });

  test("a phone tab counts each alert once: the Alerts item's total where the tab holds it, else its items added up", () => {
    const badges = navBadges(preview({ serious: 1, warning: 2 }, { "/admin/dashboard": { serious: 1 }, "/admin/inquiries": { warning: 1 }, "/admin/testimonials": { warning: 1 } }));
    expect(groupBadge(badges, ["/admin/dashboard", "/admin/alerts", "/admin/analytics"])).toEqual({ count: 3, severity: "serious", label: "3 unread" });
    expect(groupBadge(badges, ["/admin/people", "/admin/removal-requests", "/admin/testimonials", "/admin/inquiries"])).toMatchObject({ count: 2, severity: "warning" });
    expect(groupBadge(badges, ["/admin/services"])).toBeNull();
  });
});
