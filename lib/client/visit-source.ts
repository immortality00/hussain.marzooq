import { captureVisit, OWN_HOSTS, type VisitSource } from "@/lib/visit-source";

// Kept in the tab's sessionStorage from the visit's first page until an inquiry carries it; nothing leaves the browser
// before that. Storage can be off (a private window, blocked site data): then there is simply no source.
const KEY = "hm.visit";

/** Records where the visit came from, once per tab: a later page or a reload keeps the first page's record. */
export function rememberVisit(): void {
  try {
    if (sessionStorage.getItem(KEY) !== null) return;
    const visit = captureVisit({
      referrer: document.referrer,
      href: window.location.href,
      ownHosts: [...OWN_HOSTS, window.location.hostname],
    });
    sessionStorage.setItem(KEY, JSON.stringify(visit));
  } catch {
    // no storage, no record
  }
}

/** The record for this tab, as it was written; the server checks every value again. */
export function visitSource(): Partial<VisitSource> | null {
  try {
    const stored = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as unknown;
    return typeof stored === "object" && stored !== null ? (stored as Partial<VisitSource>) : null;
  } catch {
    return null;
  }
}
