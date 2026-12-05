import { deliverAdminAlert } from "@/lib/server/admin-alerts";
import { consumeFixedWindowRateLimit } from "@/lib/server/request-guards";
import type { WatchMessage } from "@/lib/watch-message";

// Resend's free plan sends 100 emails a day, shared with the inquiry alerts and the blog's confirmations. Security
// alerts are always emailed; routine ones (artwork changes, sales) up to 15 a UTC day, then by push alone.
const ROUTINE_EMAILS_PER_DAY = 15;
const DAY_MS = 24 * 60 * 60_000;

export type WatchAlertKind = "security" | "routine";
export type WatchDelivery = { reached: boolean; failed: boolean };

/** Sends one alert by push and email; it is kept on the Alerts screen first (./alerting.ts), so its link opens it. */
export async function deliverWatchAlert(message: WatchMessage, kind: WatchAlertKind, now: Date = new Date()): Promise<WatchDelivery> {
  let email = true;
  if (kind === "routine") {
    const day = now.toISOString().slice(0, 10);
    const limit = await consumeFixedWindowRateLimit({ bucket: "watch-email", key: day, limit: ROUTINE_EMAILS_PER_DAY, windowMs: DAY_MS });
    email = !limit.limited;
  }

  const outcome = await deliverAdminAlert({ kind: "watch", message, email });
  const delivery = { reached: outcome.emailed || outcome.pushed > 0, failed: outcome.emailFailed || outcome.pushFailed };
  const how = delivery.reached ? "sent" : delivery.failed ? "not delivered" : "no email or device to send to";
  console.info(`[watch] ${kind} alert “${message.title}”: ${how}`);
  return delivery;
}

/** Reached nobody because a send failed — not because nothing is set up — so worth sending again. */
export function undelivered(delivery: WatchDelivery): boolean {
  return !delivery.reached && delivery.failed;
}
