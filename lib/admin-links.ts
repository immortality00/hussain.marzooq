// Admin addresses that open a filtered list or one item — the dashboard's counts and the alerts' links (push and
// email) — and the address parameters those screens read (each screen lists them as its AdminScreen `stable`).
export const TESTIMONIAL_PARAMS = ["status", "q", "review"] as const;
export const INQUIRY_PARAMS = ["status", "open"] as const;

export function adminTestimonialsHref(status: "pending" | "approved"): string {
  return `/admin/testimonials?status=${status}`;
}

export function adminReviewHref(id: string): string {
  return `/admin/testimonials?review=${encodeURIComponent(id)}`;
}

export function adminInquiriesHref(status: string): string {
  return `/admin/inquiries?status=${encodeURIComponent(status)}`;
}

export function adminInquiryHref(id: string): string {
  return `/admin/inquiries?open=${encodeURIComponent(id)}`;
}

export function adminBlogHref(status: "waiting" | "draft" | "scheduled" | "published"): string {
  return `/admin/blog?status=${status}`;
}

export function adminBlogPostHref(id: string): string {
  return `/admin/blog/edit?id=${encodeURIComponent(id)}`;
}

// The removal requests waiting, one per person (`?request=<person id>`), brought into view and marked.
export const REMOVAL_PARAMS = ["request"] as const;

export function adminRemovalHref(personId: string): string {
  return `/admin/removal-requests?request=${encodeURIComponent(personId)}`;
}

export function adminPageHref(key: string): string {
  return `/admin/pages/${encodeURIComponent(key)}`;
}

// The Collections and contracts page: a tab per blockchain (`?chain=`), and the section or row an alert opens
// (`?focus=`), brought into view and marked once it is on screen.
export const NFT_PARAMS = ["chain", "focus"] as const;
export const NFT_CHAINS = ["tezos"] as const;
export type NftChainKey = (typeof NFT_CHAINS)[number];
export const NFT_FOCUS = [
  "wallet",
  "offers",
  "wallets",
  "admin",
  "guardian",
  "payout",
  "contracts",
  "collection",
  "minters",
  "sale",
  "offers-contract",
  "payout-contract",
  "settings",
  "unfinished",
] as const;
export type NftFocus = (typeof NFT_FOCUS)[number];

export function adminNftHref(focus?: NftFocus, chain: NftChainKey = "tezos"): string {
  return `/admin/nft?chain=${chain}${focus ? `&focus=${focus}` : ""}`;
}

// The dashboard's own sections an alert can open.
export const DASHBOARD_PARAMS = ["focus"] as const;

export function adminDashboardHref(focus?: "security" | "notifications"): string {
  return focus ? `/admin/dashboard?focus=${focus}` : "/admin/dashboard";
}

// The Alerts screen: its two boxes (`?box=archive`) and one alert opened in its window (`?alert=`) — what a push and an
// email open.
export const ALERT_PARAMS = ["box", "alert"] as const;

export function adminAlertsHref(box?: "archive"): string {
  return box ? `/admin/alerts?box=${box}` : "/admin/alerts";
}

export function adminAlertHref(id: string): string {
  return `/admin/alerts?alert=${encodeURIComponent(id)}`;
}

// A media item's editor, opened on one of its steps (the Media step holds a minted artwork's token panel).
export function adminMediaStepHref(id: string, step: "media"): string {
  return `/admin/media?edit=${encodeURIComponent(id)}&step=${step}`;
}

// The media list filtered to one category (the same address the list itself writes).
export function adminMediaCategoryHref(category: string): string {
  return `/admin/media/list?category=${encodeURIComponent(category)}`;
}

// Where an alert shows besides the Alerts screen (lib/alerts.ts): the page whose menu item counts it, the row or card
// on that page that carries its badge, and whether that row opens on its own (an inquiry, a review, a draft — opening
// it reads the alert) or is read through its badge, which opens the alert (a wallet's row, the Security card). Read
// back from the link the alert opens, so the badge and the link can't point at different places. An alert with no such
// link (a domain finding, a summary of several sales, a check that stopped) is on the Alerts screen alone.
export const ALERT_PAGES = [
  "/admin/dashboard",
  "/admin/nft",
  "/admin/inquiries",
  "/admin/testimonials",
  "/admin/removal-requests",
  "/admin/blog",
  "/admin/pages",
  "/admin/media/list",
] as const;
export type AlertPage = (typeof ALERT_PAGES)[number];
export type AlertPlace = { page: AlertPage; row: string; opens: boolean; href: string };

const BASE = "https://admin.invalid";

export function adminPlaceOf(href: string): AlertPlace | null {
  if (!href.startsWith("/admin/")) return null;
  let url: URL;
  try {
    url = new URL(href, BASE);
  } catch {
    return null;
  }
  const param = (name: string) => url.searchParams.get(name) ?? "";
  const at = (page: AlertPage, row: string, opens: boolean): AlertPlace | null => (row ? { page, row, opens, href } : null);
  const path = url.pathname;
  if (path === "/admin/nft") return at("/admin/nft", param("focus"), false);
  if (path === "/admin/dashboard") return at("/admin/dashboard", param("focus"), false);
  if (path === "/admin/inquiries") return at("/admin/inquiries", param("open"), true);
  if (path === "/admin/testimonials") return at("/admin/testimonials", param("review"), true);
  if (path === "/admin/removal-requests") return at("/admin/removal-requests", param("request"), false);
  if (path === "/admin/blog/edit") return at("/admin/blog", param("id"), true);
  if (path === "/admin/media") return at("/admin/media/list", param("edit"), true);
  const page = /^\/admin\/pages\/([^/]+)$/.exec(path);
  if (page) return at("/admin/pages", decodeURIComponent(page[1]!), true);
  return null;
}
