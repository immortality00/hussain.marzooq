import { describe, expect, test } from "vitest";
import {
  alertActions,
  alertCounts,
  alertPlaceOf,
  countsByPage,
  countSeverity,
  findingLinks,
  findingSeverity,
  isUnread,
  sortOpenAlerts,
  stepAuthor,
  totalOf,
  unreadAt,
  type AlertItem,
} from "@/lib/alerts";

// The Alerts screen's rules: what each alert can take, the order and colour of what is open, and how serious each of
// the watch's findings is.

const alert = (id: string, severity: AlertItem["severity"], updatedAt: string): AlertItem => ({
  id,
  severity,
  source: "domains",
  title: id,
  body: "",
  lines: [],
  links: [],
  place: null,
  state: "open",
  repeats: 0,
  normalAt: null,
  readAt: null,
  createdAt: updatedAt,
  updatedAt,
  closedAt: null,
  steps: [],
});

describe("answers", () => {
  test("an open alert takes its other status, a note and Archive — the one way to close it; archived, a note or Restore", () => {
    expect(alertActions({ severity: "serious", state: "open" })).toEqual(["investigating", "note", "archive"]);
    expect(alertActions({ severity: "warning", state: "investigating" })).toEqual(["open", "note", "archive"]);
    expect(alertActions({ severity: "serious", state: "closed" })).toEqual(["note", "restore"]);
  });

  test("news has no status: a note, Archive, and back again", () => {
    expect(alertActions({ severity: "news", state: "open" })).toEqual(["note", "archive"]);
    expect(alertActions({ severity: "news", state: "closed" })).toEqual(["note", "restore"]);
  });
});

describe("what is open", () => {
  const open = [
    alert("news-new", "news", "2026-12-03T10:00:00Z"),
    alert("warning", "warning", "2026-12-03T09:00:00Z"),
    alert("serious-old", "serious", "2026-12-01T09:00:00Z"),
    alert("serious-new", "serious", "2026-12-03T08:00:00Z"),
  ];

  test("serious first, then to look at, then news; newest first within each", () => {
    expect(sortOpenAlerts(open).map((item) => item.id)).toEqual(["serious-new", "serious-old", "warning", "news-new"]);
  });

  test("every open alert is unread until opened; an archived one is neither", () => {
    expect(open.every(isUnread)).toBe(true);
    expect(isUnread({ state: "open", readAt: "2026-12-03T11:05:00Z" })).toBe(false);
    expect(isUnread({ state: "investigating", readAt: null })).toBe(true);
    expect(isUnread({ state: "closed", readAt: null })).toBe(false);
  });

  test("counted only while unread, whatever their seriousness, and coloured by the most serious", () => {
    expect(alertCounts(open)).toEqual({ serious: 2, warning: 1, news: 1 });
    const read = { ...alert("news-read", "news", "2026-12-03T11:00:00Z"), readAt: "2026-12-03T11:05:00Z" };
    const seriousRead = { ...alert("serious-read", "serious", "2026-12-03T11:00:00Z"), readAt: "2026-12-03T11:05:00Z" };
    const archived = { ...alert("archived", "serious", "2026-12-03T11:00:00Z"), state: "closed" as const };
    expect(alertCounts([...open, read, seriousRead, archived])).toEqual({ serious: 2, warning: 1, news: 1 });
    expect(totalOf(alertCounts(open))).toBe(4);
    expect(countSeverity({ serious: 1, warning: 3, news: 2 })).toBe("serious");
    expect(countSeverity({ serious: 0, warning: 1, news: 2 })).toBe("warning");
    expect(countSeverity({ serious: 0, warning: 0, news: 2 })).toBe("news");
  });
});

describe("history", () => {
  test("a step names its device; without one, the watch for its checks, the site for the rest", () => {
    expect(stepAuthor("Mac · Safari", "inquiries")).toBe("Mac · Safari");
    for (const source of ["contracts", "domains", "wallets", "watch"] as const) expect(stepAuthor(null, source)).toBe("The watch");
    for (const source of ["inquiries", "reviews", "privacy", "blog", "pages", "minting"] as const) expect(stepAuthor(null, source)).toBe("The site");
  });
});

describe("the watch's findings", () => {
  test("a change at the registry, in DNS or at the site is serious; an end date or a low balance needs a look", () => {
    for (const key of ["registry:hussain.art:ns", "registry:hussain.art:registrar", "registry:hussain.art:lock", "dns:hussain.art:MX", "web:www.hussain.art", "web:certificate", "web:certificate:names"]) {
      expect(findingSeverity(key), key).toBe("serious");
    }
    for (const key of ["registry:hussain.art:expiry", "web:certificate:expiry", "balance:tz1abc"]) {
      expect(findingSeverity(key), key).toBe("warning");
    }
  });

  test("each links where to look into it", () => {
    expect(findingLinks("dns:_dmarc.hussain.art:TXT")).toEqual([
      { label: "Look the record up", href: "https://dns.google/query?name=_dmarc.hussain.art&type=TXT" },
    ]);
    expect(findingLinks("registry:hussain-marzooq.com:lock")[0]!.href).toBe("https://lookup.icann.org/en/lookup?name=hussain-marzooq.com");
    expect(findingLinks("web:www.hussain.art")).toEqual([{ label: "Open www.hussain.art", href: "https://www.hussain.art/" }]);
    expect(findingLinks("web:certificate:expiry")[0]!.href).toContain("ssllabs.com");
    expect(findingLinks("balance:tz1abc").map((link) => link.href)).toEqual([
      "/admin/nft?chain=tezos&focus=wallets",
      expect.stringMatching(/\/tz1abc$/),
    ]);
  });
});

describe("where an alert shows", () => {
  const links = (...hrefs: string[]) => hrefs.map((href) => ({ label: "Open", href }));
  const placed = (id: string, severity: AlertItem["severity"], href: string) => ({
    ...alert(id, severity, "2026-12-03T10:00:00Z"),
    links: links(href),
    place: alertPlaceOf(links(href)),
  });

  test("the row or card its first admin link opens; the Alerts screen alone with only outside links or a whole list", () => {
    expect(alertPlaceOf(links("https://shadownet.tzkt.io/oo1", "/admin/nft?chain=tezos&focus=payout"))).toEqual({
      page: "/admin/nft",
      row: "payout",
      opens: false,
      href: "/admin/nft?chain=tezos&focus=payout",
    });
    expect(alertPlaceOf(links("/admin/inquiries?open=abc"))).toMatchObject({ page: "/admin/inquiries", row: "abc", opens: true });
    expect(alertPlaceOf(links("/admin/media/list?category=nft"))).toBeNull();
    expect(alertPlaceOf(links("https://dns.google/query?name=hussain.art&type=MX"))).toBeNull();
    expect(alertPlaceOf([])).toBeNull();
  });

  test("a row's badge counts its unread alerts; the page's menu item all of the page's", () => {
    const payout = placed("payout", "serious", "/admin/nft?chain=tezos&focus=payout");
    const low = placed("low", "warning", "/admin/nft?chain=tezos&focus=wallets");
    const read = { ...placed("read", "serious", "/admin/nft?chain=tezos&focus=payout"), readAt: "2026-12-03T11:00:00Z" };
    const inquiry = placed("inquiry", "warning", "/admin/inquiries?open=abc");
    const all = [payout, low, read, inquiry, alert("dns", "serious", "2026-12-03T10:00:00Z")];
    expect(unreadAt(all, "/admin/nft", "payout").map((item) => item.id)).toEqual(["payout"]);
    expect(unreadAt(all, "/admin/nft").map((item) => item.id)).toEqual(["payout", "low"]);
    expect(countsByPage(all)).toEqual({
      "/admin/nft": { serious: 1, warning: 1, news: 0 },
      "/admin/inquiries": { serious: 0, warning: 1, news: 0 },
    });
  });
});
