// How often each copy of the artwork asks for its sky. Netlify's free plan answers 1,000,000 edge requests a month; when
// so many copies are open that they would pass it, the site slows all of them, and speeds them up again when it can.
// Relative imports with extensions (the edge function reads this too).

import { PACES } from "./message.ts";

export const USUAL_PACE = 30;
/** One question in this many leaves a mark, so the site can count them without writing each one. */
export const COUNTED_ONE_IN = 100;
export const ASKS_PREFIX = "asks/";

/** Her part of the plan's million: the admin's own pages use the same allowance. */
const MONTH_LIMIT = 800_000;
const HOUR_MS = 60 * 60_000;
const RATE_HOURS = 6;
const MONTH_HOURS = 30 * 24;
const SETTLE_MS = 3 * HOUR_MS;
const FASTER_AFTER_MS = 24 * HOUR_MS;

/** An hour of the day the marks are kept under: "2026-12-29T14". */
export const hourKey = (at: number) => new Date(at).toISOString().slice(0, 13);
export const askMark = (at: number, id: string) => `${ASKS_PREFIX}${hourKey(at)}/${id}`;
export const hourOfMark = (key: string) => key.slice(ASKS_PREFIX.length).split("/")[0] ?? "";

export type PaceState = {
  /** Marks left in each full hour. */
  hours: Record<string, number>;
  pace: number;
  paceSince: number;
};

const SLOWER = PACES.filter((pace) => pace >= USUAL_PACE);

/** The questions this month, were they to go on at the rate of the last hours, or a whole month at that rate when that is
 * more. `speed`: how much faster than now. */
export function monthAhead(hours: PaceState["hours"], now: number, speed = 1): number {
  const month = hourKey(now).slice(0, 7);
  const asked = Object.entries(hours).reduce((sum, [hour, marks]) => (hour.startsWith(month) ? sum + marks : sum), 0);
  let recent = 0;
  for (let back = 1; back <= RATE_HOURS; back++) recent += hours[hourKey(now - back * HOUR_MS)] ?? 0;
  const anHour = (recent / RATE_HOURS) * speed;
  const date = new Date(now);
  const hoursLeft = (Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1) - now) / HOUR_MS;
  return Math.max(asked + anHour * hoursLeft, anHour * MONTH_HOURS) * COUNTED_ONE_IN;
}

/** The pace to keep from now on. It slows one step at a time and waits three hours to see what that did; it speeds up
 * after a day, only when the faster pace would leave room to spare. */
export function choosePace({ hours, pace, paceSince }: PaceState, now: number): number {
  const step = Math.max(0, SLOWER.indexOf(pace as (typeof SLOWER)[number]));
  if (monthAhead(hours, now) > MONTH_LIMIT) return now - paceSince >= SETTLE_MS ? (SLOWER[step + 1] ?? SLOWER[step]!) : SLOWER[step]!;
  const faster = SLOWER[step - 1];
  if (faster === undefined || now - paceSince < FASTER_AFTER_MS) return SLOWER[step]!;
  return monthAhead(hours, now, SLOWER[step]! / faster) < MONTH_LIMIT * 0.7 ? faster : SLOWER[step]!;
}
