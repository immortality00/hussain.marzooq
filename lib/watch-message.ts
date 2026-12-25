// An alert of the scheduled watch (lib/server/watch): what the push shows and what the email to hussain@ says.
// Runtime-agnostic, so the pure builders (lib/nft/watch-alerts.ts, lib/watch-findings.ts) and their tests use it.

export type WatchMessage = {
  /** The push's title, and the email's subject and heading. */
  title: string;
  /** The push's text. */
  body: string;
  /** The email's paragraphs. */
  lines: string[];
  /** An address printed under the paragraphs (the operation on TzKT). */
  link?: { lead: string; href: string };
  /** The admin page the push and the email's button open. */
  url: string;
};

/** A message with the key that keeps it from being sent twice when a check is retried. */
export type KeyedMessage = { key: string; message: WatchMessage };

/** An alert's line on the Alerts screen. */
const LINE_MAX = 160;
/** What the phone gets: every message whole (the longest is about 200 characters); only a summary of many is cut. */
export const PUSH_BODY_MAX = 400;

/** One line of plain text, cut at a word with an ellipsis. */
export function cut(text: string, max: number = LINE_MAX): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const head = flat.slice(0, max - 1);
  const atWord = head.lastIndexOf(" ");
  return `${(atWord > max / 2 ? head.slice(0, atWord) : head).trimEnd()}…`;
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

const UTC_DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** "3 Dec 2026, 14:20 Dubai time": an alert is read on any device, wherever it is. */
export function dubaiTime(value: Date | string | number): string {
  return `${DUBAI_TIME.format(new Date(value))} Dubai time`;
}

/** "22 October 2027": a registry's or a certificate's own day (UTC), as the registrar and Netlify show it. */
export function utcDate(value: Date | string | number): string {
  return UTC_DATE.format(new Date(value));
}

export function capitalize(text: string): string {
  return text ? text[0]!.toUpperCase() + text.slice(1) : text;
}
