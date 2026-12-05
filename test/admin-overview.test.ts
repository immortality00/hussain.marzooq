import { describe, expect, test } from "vitest";
import { alertPlaceOf, type AlertItem, type AlertSource } from "@/lib/alerts";
import { overviewOf } from "@/lib/client/admin-overview";
import { groupBadge, navBadges } from "@/lib/client/nav-badges";
import type { AdminSnapshot } from "@/lib/server/admin-snapshot";

function data(overrides: Partial<Record<keyof AdminSnapshot, unknown>> = {}) {
  return {
    dashboard: { stats: { inquiries: { active: 0 }, testimonials: { total: 0 }, people: 0, services: 0, privateGalleries: 0 } },
    testimonials: [],
    inquiries: [],
    removal: { items: [], history: [] },
    people: [],
    services: [],
    galleries: [],
    pages: { settings: {}, seo: {}, sections: {}, sectionsUpdatedAt: {} },
    blog: { posts: [], forms: {}, categoryOptions: [] },
    push: { publicKey: null, devices: [] },
    security: { passkeys: [], signIns: [] },
    nft: { mintingOpen: false, unfinished: [] },
    alerts: { open: [], archive: [] },
    ...overrides,
  } as unknown as AdminSnapshot;
}

describe("dashboard: the library's sizes, from the lists on the phone", () => {
  test("counts what the phone holds, and an archived, resolved or rejected inquiry is not active", () => {
    const overview = overviewOf(
      data({
        testimonials: [{}, {}, {}],
        people: [{}, {}],
        services: [{}],
        galleries: [{}, {}],
        pages: { settings: { dancing: { isActive: false }, blog: { isActive: false }, nft: { isActive: true } }, seo: {}, sections: {}, sectionsUpdatedAt: {} },
        inquiries: [
          { status: "new", isArchived: false },
          { status: "in-progress", isArchived: false },
          { status: "resolved", isArchived: false },
          { status: "rejected", isArchived: false },
          { status: "new", isArchived: true },
        ],
      })
    );
    expect(overview.dashboard.stats).toMatchObject({
      testimonials: { total: 3 },
      inquiries: { active: 2 },
      people: 2,
      services: 1,
      privateGalleries: 2,
    });
    expect(overview.dashboard.hidden).toBe(2);
  });
});

describe("alerts: one rule — every number counts the unread ones", () => {
  const alert = (id: string, severity: AlertItem["severity"], href: string | null, readAt: string | null = null, source: AlertSource = "contracts") => {
    const links = href ? [{ label: "Open", href }] : [];
    return { id, severity, source, state: "open", readAt, links, place: alertPlaceOf(links) } as unknown as AlertItem;
  };
  const withAlerts = (open: AlertItem[]) => overviewOf(data({ alerts: { open, archive: [] } }));

  test("the Alerts item counts every unread alert, a page's item those placed on it; reading one lowers both at once", () => {
    const vote = alert("vote", "serious", "/admin/nft?chain=tezos&focus=payout");
    const dns = alert("dns", "serious", null);
    const inquiry = alert("inquiry", "warning", "/admin/inquiries?open=abc");
    const before = navBadges(withAlerts([vote, dns, inquiry]));
    expect(before["/admin/alerts"]).toMatchObject({ count: 3, severity: "serious", label: "3 unread" });
    expect(before["/admin/nft"]).toMatchObject({ count: 1, severity: "serious" });
    expect(before["/admin/inquiries"]).toMatchObject({ count: 1, severity: "warning" });

    const after = navBadges(withAlerts([{ ...vote, readAt: "2026-12-04T10:00:00Z" }, dns, inquiry]));
    expect(after["/admin/alerts"]).toMatchObject({ count: 2, severity: "serious" });
    expect(after["/admin/nft"]).toBeUndefined();
  });

  test("an archived alert counts nowhere", () => {
    const archived = { ...alert("old", "serious", "/admin/nft?chain=tezos&focus=admin"), state: "closed" } as AlertItem;
    expect(navBadges(withAlerts([archived]))).toEqual({});
  });

  test("the dashboard's and a page's numbers are the menu's", () => {
    const overview = withAlerts([alert("low", "warning", "/admin/nft?chain=tezos&focus=payout"), alert("sale", "news", null)]);
    expect(overview.alerts.all).toEqual({ serious: 0, warning: 1, news: 1 });
    expect(overview.alerts.pages["/admin/nft"]).toEqual({ serious: 0, warning: 1, news: 0 });
  });

  test("the dashboard's Needs attention counts each kind's unread alerts; a read one drops out of its row and the total", () => {
    const read = "2026-12-04T10:00:00Z";
    const overview = withAlerts([
      alert("inquiry-1", "warning", "/admin/inquiries?open=a", null, "inquiries"),
      alert("inquiry-2", "warning", "/admin/inquiries?open=b", read, "inquiries"),
      alert("review", "warning", "/admin/testimonials?review=c", null, "reviews"),
      alert("draft", "news", "/admin/blog/edit?id=d", null, "blog"),
      alert("vote", "serious", "/admin/nft?chain=tezos&focus=payout", null, "contracts"),
    ]);
    expect(overview.alerts.sources).toEqual({
      inquiries: { serious: 0, warning: 1, news: 0 },
      reviews: { serious: 0, warning: 1, news: 0 },
      blog: { serious: 0, warning: 0, news: 1 },
      contracts: { serious: 1, warning: 0, news: 0 },
    });
    expect(overview.alerts.all).toEqual({ serious: 1, warning: 2, news: 1 });
  });

  test("a group of the phone's bottom bar never counts the same alert twice", () => {
    const badges = navBadges(withAlerts([alert("security", "serious", "/admin/dashboard?focus=security"), alert("dns", "warning", null)]));
    expect(groupBadge(badges, ["/admin/dashboard", "/admin/alerts"])).toMatchObject({ count: 2, severity: "serious" });
    expect(groupBadge(badges, ["/admin/inquiries", "/admin/testimonials"])).toBeNull();
  });
});
