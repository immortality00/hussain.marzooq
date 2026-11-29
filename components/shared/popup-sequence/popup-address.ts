import { currentHistoryEntry } from "@/lib/client/history-entry";
import { saveScroll } from "@/lib/client/scroll-positions";

// A popup's address (DL1). Opening a work, or an exhibition city's window, shows its own address
// without loading a page; moving to another work changes it in place (no new history step); Close
// or Back returns to what was under it. Popups stack: a work opened in a city's window is a step
// over the city's step. Each step keeps the address under it (`page`) and the page under the whole
// stack (`base`), so Close knows where to go, a return to the step (Back from a page opened in the
// popup) can open everything again, and the preloader and a person's own name know which page is on
// screen (`pagePathFor`).

/** The page an address shows under its popup when the visitor arrives at it: where Close goes. */
export type PopupPage = { path: string; title: string };

type PopupEntry = {
  /** The page under every popup of the stack, and its title. */
  base: string;
  baseTitle: string;
  /** The address directly under this popup (the page, or the popup it opened over), and its title. */
  page: string;
  pageTitle: string;
  /** This popup added the step: Close goes Back. Otherwise the visitor arrived at its address. */
  pushed: boolean;
};

const STATE_KEY = "hmPopup";
export const POPUP_ADDRESS_EVENT = "hm-popup-address";

/** Every address a popup showed, with its step and title: Next.js still renders one for a moment after Back. */
const shown = new Map<string, PopupEntry & { title: string }>();

const pathOnly = (path: string) => path.split(/[?#]/)[0] || "/";

export function popupEntryOf(state: unknown): PopupEntry | null {
  const entry = state && typeof state === "object" ? (state as Record<string, unknown>)[STATE_KEY] : null;
  if (!entry || typeof entry !== "object") return null;
  const { base, baseTitle, page, pageTitle, pushed } = entry as Record<string, unknown>;
  if (![base, baseTitle, page, pageTitle].every((value) => typeof value === "string")) return null;
  return { base, baseTitle, page, pageTitle, pushed: pushed === true } as PopupEntry;
}

function currentEntry(): PopupEntry | null {
  return typeof window === "undefined" ? null : popupEntryOf(window.history.state);
}

// Only this key is passed: Next.js copies its own into the step, and would ignore a write that
// already carries them.
const stateWith = (entry: PopupEntry) => ({ [STATE_KEY]: entry });

function announce() {
  window.dispatchEvent(new Event(POPUP_ADDRESS_EVENT));
}

function settle(href: string, entry: PopupEntry, title: string) {
  shown.set(href, { ...entry, title });
  document.title = title;
  announce();
  listenForTraversals();
}

/** A popup opens: a new history step at its address, over the page (or the popup) on screen, which keeps its scroll. */
export function pushPopupAddress(href: string, title: string) {
  const under = currentEntry();
  const here = window.location.pathname + window.location.search;
  const entry: PopupEntry = {
    base: under?.base ?? here,
    baseTitle: under?.baseTitle ?? document.title,
    page: here,
    pageTitle: document.title,
    pushed: true,
  };
  const scrollY = window.scrollY;
  window.history.pushState(stateWith(entry), "", href);
  const key = currentHistoryEntry()?.key;
  if (key) saveScroll(key, scrollY);
  settle(href, entry, title);
}

/** The popup moves to another work: the same step, at the new address. */
export function replacePopupAddress(href: string, title: string) {
  const entry = currentEntry();
  if (!entry) return;
  window.history.replaceState(stateWith(entry), "", href);
  settle(href, entry, title);
}

/** The popup's address is on screen: its title, and the step marked when the visitor arrived at it. */
export function markPopupArrival(href: string, title: string, page: PopupPage | null) {
  const entry = currentEntry();
  if (entry) return settle(href, entry, title);
  const under = page ?? { path: `/${href.split("/")[1] ?? ""}`, title: "Hussain.Art" };
  const marked = { base: under.path, baseTitle: under.title, page: under.path, pageTitle: under.title, pushed: false };
  window.history.replaceState(stateWith(marked), "");
  settle(href, marked, title);
}

/** A work with no address of its own (hidden): the address shows what is under the popup, still its step. */
export function showPageAddress() {
  const entry = currentEntry();
  if (!entry || window.location.pathname === pathOnly(entry.page)) return;
  window.history.replaceState(stateWith(entry), "", entry.page);
  document.title = entry.pageTitle;
  announce();
}

// The step becomes what was under the popup: the popup it opened over (as a step the visitor arrived
// at), or the page itself.
function replaceWithUnder(entry: PopupEntry) {
  const parent: PopupEntry | null =
    entry.page === entry.base
      ? null
      : { base: entry.base, baseTitle: entry.baseTitle, page: entry.base, pageTitle: entry.baseTitle, pushed: false };
  document.title = entry.pageTitle;
  window.history.replaceState(parent ? stateWith(parent) : {}, "", entry.page);
  announce();
}

/** Close, while the popup's address (`href`) is on screen: Back when the popup added the step, else in place. */
export function leavePopupAddress(href: string | null) {
  const entry = currentEntry();
  if (!entry || !href || window.location.pathname !== href) return;
  if (!entry.pushed) return replaceWithUnder(entry);
  document.title = entry.pageTitle;
  window.history.back();
}

/** A step left at a popup's address with nothing to show it: it becomes what was under it. */
export function forgetPopupAddress() {
  const entry = currentEntry();
  if (entry) replaceWithUnder(entry);
}

// Back and Forward between a popup's steps: each step's own title (the popup open at it, or the page).
let listening = false;
function listenForTraversals() {
  if (listening) return;
  listening = true;
  window.addEventListener("popstate", () => {
    const entry = currentEntry();
    const top = shown.get(window.location.pathname);
    if (entry && top) {
      document.title = top.title;
      return;
    }
    if (entry) return;
    const page = [...shown.values()].find((step) => pathOnly(step.base) === window.location.pathname);
    if (page) document.title = page.baseTitle;
  });
}

/** The page under every popup on screen: the step's base, or the address's while Next.js catches up after Back. */
export function pagePathFor(pathname: string): string {
  const entry = currentEntry();
  if (entry) return pathOnly(entry.base);
  const step = shown.get(pathname);
  return step ? pathOnly(step.base) : pathname;
}

/** Whether this history step is a popup's over the page at `base`. */
export function isPopupStepOn(base: string): boolean {
  const entry = currentEntry();
  return Boolean(entry && pathOnly(entry.base) === base);
}

/** Back to what a popup opened over (it was on screen already), not an arrival at it. */
export function isReturnToPageUnderPopup(previousPath: string, path: string): boolean {
  const step = shown.get(previousPath);
  return Boolean(step?.pushed && pathOnly(step.page) === path);
}

/**
 * A Back or Forward between a popup and what is under it: the page stays where it is (the popup may
 * have scrolled it to the card it ended on).
 */
export function isPopupStep(previousPath: string, path: string): boolean {
  const entry = currentEntry();
  return isReturnToPageUnderPopup(previousPath, path) || Boolean(entry && pathOnly(entry.page) === previousPath);
}

/** The address directly under the popup on screen: a popup sitting under it (a city under its work) is still open. */
export function addressUnderPopup(): string | null {
  const entry = currentEntry();
  return entry ? pathOnly(entry.page) : null;
}

export function subscribePopupAddress(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  window.addEventListener(POPUP_ADDRESS_EVENT, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(POPUP_ADDRESS_EVENT, onChange);
  };
}
