// An alert of the scheduled watch (lib/server/watch): what the push shows and what the email to hussain@ says.
// Runtime-agnostic, so the pure builders (lib/nft/watch-alerts.ts, lib/watch-findings.ts) and their tests use it.

/** An address printed under an email's paragraphs: the operation on TzKT, an outside contract. */
export type WatchLink = { lead: string; href: string };

export type WatchMessage = {
  /** What happened, in a few words: the push's title, and the email's subject and heading. */
  title: string;
  /** The push's text: who, how much, what it means and what to do. */
  body: string;
  /** The email's paragraphs. */
  lines: string[];
  links?: WatchLink[];
  /** The admin page the push and the email's button open. */
  url: string;
};

/** A message with the key that keeps it from being sent twice when a check is retried. */
export type KeyedMessage = { key: string; message: WatchMessage };

/** An alert's line on the Alerts screen. */
const LINE_MAX = 160;
/** What the phone gets: every message whole (the longest is about 420 characters); see `several` for one about many. */
export const PUSH_BODY_MAX = 500;

/**
 * What a message about several things shows on the phone: all of it when it fits, else each one's title, so none is
 * lost to the cut; the email and the alert hold the rest.
 */
export function several(parts: { title: string; said: string }[]): string {
  const whole = parts.map(({ said }) => said).join(" ");
  return whole.length <= PUSH_BODY_MAX ? whole : cut(`${parts.map(({ title }) => title).join(". ")}. Open this to see what each one means.`, PUSH_BODY_MAX);
}

/** One line of plain text, cut at a word with an ellipsis. */
export function cut(text: string, max: number = LINE_MAX): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const head = flat.slice(0, max - 1);
  const atWord = head.lastIndexOf(" ");
  return `${(atWord > max / 2 ? head.slice(0, atWord) : head).trimEnd()}…`;
}

/**
 * An alert's line on the Alerts screen: as many whole sentences as fit, since the alert opens to the rest. A question
 * is never left without what follows it ("Not you?"), and a first sentence too long is cut.
 */
export function wholeSentences(text: string, max: number = LINE_MAX): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const end = [...flat.slice(0, max + 1).matchAll(/[.!](?= )/g)].at(-1)?.index;
  return end === undefined ? cut(flat, max) : flat.slice(0, end + 1);
}

const DUBAI_TIME = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Asia/Dubai",
});

const DUBAI_DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Dubai" });

const UTC_DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** "3 Dec 2026, 14:20 Dubai time": an alert is read on any device, wherever it is. */
export function dubaiTime(value: Date | string | number): string {
  return `${DUBAI_TIME.format(new Date(value))} Dubai time`;
}

/** "23 Dec 2026", as the day is in Dubai. */
export function dubaiDay(value: Date | string | number): string {
  return DUBAI_DAY.format(new Date(value));
}

/** "22 October 2027": a registry's or a certificate's own day (UTC), as the registrar and Netlify show it. */
export function utcDate(value: Date | string | number): string {
  return UTC_DATE.format(new Date(value));
}

export function capitalize(text: string): string {
  return text ? text[0]!.toUpperCase() + text.slice(1) : text;
}
