import { adminDashboardHref, adminNftHref, adminPlaceOf, ALERT_PAGES, type AlertPage, type AlertPlace } from "@/lib/admin-links";
import { NETLIFY_EDGE_LOG, NETLIFY_VARIABLES, netlifyFunctionHref } from "@/lib/netlify-pages";
import { explorerUrl } from "@/lib/nft/tezos-contracts";

// The admin's alerts (the Alerts screen) — the one place for everything that needs Hussain: what the watch found, a new
// inquiry, review or removal request, a blog draft made from new media, a mint left unfinished, a page missing an image,
// a refused sign-in and his own guarded changes, each kept with everything that happened to it since. Each one is
// unread until he opens it or the thing it is about; every number in the admin counts the unread ones; and the row or
// card it is about carries a badge until then. Runtime-agnostic: the server writes them; the screens read them.

export type { AlertPage, AlertPlace };

/** Red, yellow or no colour: something that may be an attack or an outage, something to look at, and news (a sale, a
 * listing, a change of his own) that only needs seeing. */
export type AlertSeverity = "serious" | "warning" | "news";
export type AlertSource =
  | "contracts"
  | "domains"
  | "wallets"
  | "watch"
  | "sign-in"
  | "you"
  | "inquiries"
  | "reviews"
  | "privacy"
  | "blog"
  | "pages"
  | "minting";
/** Nothing closes on its own: an alert stays open — back to normal or not, read or not — until he archives it. Why
 * he archived it, if he wants to say, is his note. */
export type AlertState = "open" | "investigating" | "closed";
export type AlertStepKind =
  | "found"
  | "again"
  | "normal"
  | "note"
  | "investigating"
  | "opened"
  | "archived"
  | "viewed"
  | "unread"
  | "restored";

/** A line of an alert's history: when, what, on which device (null: the watch), and the note written with it. */
export type AlertStep = { at: string; kind: AlertStepKind; by: string | null; note: string | null };
export type AlertLink = { label: string; href: string };

export type AlertItem = {
  id: string;
  severity: AlertSeverity;
  source: AlertSource;
  title: string;
  body: string;
  lines: string[];
  links: AlertLink[];
  /** The row or card it is about, which carries its badge while it is unread; null: the Alerts screen alone. */
  place: AlertPlace | null;
  state: AlertState;
  repeats: number;
  normalAt: string | null;
  /** When he last opened it; null while unread — new, or seen again or back to normal since. */
  readAt: string | null;
  createdAt: string;
  updatedAt: string;
  closedAt: string | null;
  steps: AlertStep[];
};

export type AdminAlerts = { open: AlertItem[]; archive: AlertItem[] };

/** What an answer to an alert can be; each needs Face ID / Touch ID or the password, checked with the change. */
export const ALERT_ACTIONS = ["note", "investigating", "open", "archive", "restore"] as const;
export type AlertAction = (typeof ALERT_ACTIONS)[number];

/** The answers several alerts can take at once: archive them, or bring them back. */
export const BULK_ACTIONS = ["archive", "restore"] as const satisfies readonly AlertAction[];
export type BulkAlertAction = (typeof BULK_ACTIONS)[number];

export const NOTE_MAX = 2000;

/** The answers an alert takes now: its status (open, or looking into it), a note, and archiving it; news has no
 * status; an archived alert takes a note or comes back. */
export function alertActions(alert: Pick<AlertItem, "severity" | "state">): AlertAction[] {
  if (alert.state === "closed") return ["note", "restore"];
  if (alert.severity === "news") return ["note", "archive"];
  return [alert.state === "open" ? "investigating" : "open", "note", "archive"];
}

/** An open alert he hasn't opened since it came in, since it was seen again or went back to normal, or since he marked
 * it unread: bold, with a dot. */
export const isUnread = (alert: Pick<AlertItem, "state" | "readAt">) => alert.state !== "closed" && !alert.readAt;

const RANK: Record<AlertSeverity, number> = { serious: 0, warning: 1, news: 2 };

/** Open alerts, the serious first, then those to look at, then news; newest first within each. */
export function sortOpenAlerts(alerts: AlertItem[]): AlertItem[] {
  return [...alerts].sort((a, b) => RANK[a.severity] - RANK[b.severity] || b.updatedAt.localeCompare(a.updatedAt));
}

export type AlertCounts = Record<AlertSeverity, number>;

/** The one rule for every number about alerts — the menu's badges, the Collections page, the dashboard, the Alerts
 * screen: the alerts he hasn't read, by seriousness. Opening an alert (or archiving it) takes it out of every count at
 * once; seen again or back to normal, it counts again. */
export function alertCounts(alerts: Pick<AlertItem, "severity" | "state" | "readAt">[]): AlertCounts {
  const counts: AlertCounts = { serious: 0, warning: 0, news: 0 };
  for (const alert of alerts) if (isUnread(alert)) counts[alert.severity] += 1;
  return counts;
}

export const totalOf = (counts: AlertCounts) => counts.serious + counts.warning + counts.news;

/** The colour of a count of alerts: red while any is serious, yellow while any needs a look, else none. */
export function countSeverity(counts: AlertCounts): AlertSeverity {
  return counts.serious ? "serious" : counts.warning ? "warning" : "news";
}

/** Where an alert shows: the place its first link to a row or card of the admin opens (lib/admin-links.ts). */
export function alertPlaceOf(links: AlertLink[]): AlertPlace | null {
  for (const link of links) {
    const place = adminPlaceOf(link.href);
    if (place) return place;
  }
  return null;
}

/** The unread alerts about one row or card of a page — what its badge counts — or, without `row`, about the page. */
export function unreadAt(alerts: AlertItem[], page: AlertPage, row?: string): AlertItem[] {
  return alerts.filter((alert) => isUnread(alert) && alert.place?.page === page && (row === undefined || alert.place.row === row));
}

/** The unread alerts by page: each menu item's badge. */
export function countsByPage(alerts: AlertItem[]): Partial<Record<AlertPage, AlertCounts>> {
  const counts: Partial<Record<AlertPage, AlertCounts>> = {};
  for (const page of ALERT_PAGES) {
    const here = unreadAt(alerts, page);
    if (here.length) counts[page] = alertCounts(here);
  }
  return counts;
}

/** The unread alerts by kind: each a row of the dashboard's Needs attention. */
export function countsBySource(alerts: AlertItem[]): Partial<Record<AlertSource, AlertCounts>> {
  const counts: Partial<Record<AlertSource, AlertCounts>> = {};
  for (const alert of alerts) {
    if (!isUnread(alert)) continue;
    const kind = (counts[alert.source] ??= { serious: 0, warning: 0, news: 0 });
    kind[alert.severity] += 1;
  }
  return counts;
}

/** A check's finding, by its key: a change at the registry, in DNS or at the site's addresses may be an attack or an
 * outage; an end date coming up, a wallet running low or a check that can't run needs a look. */
export function findingSeverity(key: string): AlertSeverity {
  if (/^registry:[^:]+:expiry$/.test(key) || key === "web:certificate:expiry") return "warning";
  if (key.startsWith("registry:") || key.startsWith("dns:") || key.startsWith("web:")) return "serious";
  return "warning";
}

/** Where to look into a finding: the record as the world sees it, the wallet, the backup's page at Netlify, where a
 * new key is made and put in, or what the artworks' weather address wrote. */
export function findingLinks(key: string): AlertLink[] {
  const [kind, name = "", detail = ""] = key.split(":");
  if (kind === "dns") return [{ label: "Look the record up", href: `https://dns.google/query?name=${encodeURIComponent(name)}&type=${encodeURIComponent(detail)}` }];
  if (kind === "registry") return [{ label: "Look the domain up", href: `https://lookup.icann.org/en/lookup?name=${encodeURIComponent(name)}` }];
  if (kind === "web" && name === "certificate") {
    return [{ label: "Test the certificate", href: "https://www.ssllabs.com/ssltest/analyze.html?d=hussain.art" }];
  }
  if (kind === "web") return [{ label: `Open ${name}`, href: `https://${name}/` }];
  if (kind === "balance") {
    return [
      { label: "Open the wallets", href: adminNftHref("wallets") },
      { label: "The wallet on TzKT", href: explorerUrl(name) },
    ];
  }
  if (kind === "royalties") return [{ label: "Open the payout contract", href: adminNftHref("payout-contract") }];
  if (kind === "backup") return [{ label: "Open db-backup in Netlify", href: netlifyFunctionHref("db-backup") }];
  if (kind === "sky") return [{ label: "Open the weather's log in Netlify", href: NETLIFY_EDGE_LOG }];
  if (kind === "key") {
    return [
      { label: "Open Pinata's API keys", href: "https://app.pinata.cloud/developers/api-keys" },
      { label: "Open the site's variables in Netlify", href: NETLIFY_VARIABLES },
    ];
  }
  return [];
}

const WATCH_SOURCES: readonly AlertSource[] = ["contracts", "domains", "wallets", "watch"];

/** Who took a step of an alert's history: the device it was taken on, else the watch (its checks) or the site itself (a
 * visitor's inquiry, a draft made from new media, a page left without an image). */
export function stepAuthor(by: string | null, source: AlertSource): string {
  return by ?? (WATCH_SOURCES.includes(source) ? "The watch" : "The site");
}

export const SECURITY_PLACE: AlertLink = { label: "Open Security", href: adminDashboardHref("security") };

export const SEVERITY_WORDS: Record<AlertSeverity, string> = { serious: "Serious", warning: "Needs a look", news: "News" };

export const SOURCE_WORDS: Record<AlertSource, string> = {
  contracts: "Contracts",
  domains: "Domains",
  wallets: "Wallets",
  watch: "Watch",
  "sign-in": "Sign-in",
  you: "Your change",
  inquiries: "Inquiry",
  reviews: "Review",
  privacy: "Removal request",
  blog: "Blog",
  pages: "Pages",
  minting: "Minting",
};

export const STEP_WORDS: Record<AlertStepKind, string> = {
  found: "Raised",
  again: "Seen again",
  normal: "Ended",
  note: "Note",
  investigating: "Looking into it",
  opened: "Back to open",
  archived: "Archived",
  viewed: "Read",
  unread: "Marked as unread",
  restored: "Restored",
};

export const ACTION_WORDS: Record<AlertAction, { button: string; done: string }> = {
  note: { button: "Add note", done: "Note added." },
  investigating: { button: "Looking into it", done: "Marked as looking into it." },
  open: { button: "Open", done: "Marked as open." },
  archive: { button: "Archive", done: "Alert archived." },
  restore: { button: "Restore", done: "Alert restored." },
};

/** The same answer to several alerts at once, in a done message: "3 archived". */
export const BULK_VERBS: Record<BulkAlertAction, string> = { archive: "archived", restore: "restored" };
