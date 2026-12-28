import type { Db } from "mongodb";
import { adminAlertsHref } from "@/lib/admin-links";
import { checksStoppedEmail } from "@/lib/server/alert-emails";
import { alertDelivery } from "@/lib/server/email";
import { fullAccessResend } from "@/lib/server/resend-full-access";
import { dubaiTime, type WatchMessage } from "@/lib/watch-message";
import { keepWatchNews } from "./alerting";
import { deliverWatchAlert } from "./deliver";
import { watchStates } from "./state";

// Once the watch stops, nothing on the site is left to say so. So an email that says it waits at Resend, an hour ahead,
// and the runs that work keep moving it an hour ahead: only their silence lets it go out. It is one email, moved every
// 10 minutes, so it takes nothing from the day's sends.

const SILENCE_MS = 60 * 60_000;
const MOVE_EVERY_MS = 9.5 * 60_000;
/** A run tried to move it this recently: the checks never stopped, Resend didn't answer. */
const RAN_LATELY_MS = 30 * 60_000;

type StoppedEmailDoc = {
  _id: "stopped-email";
  emailId: string;
  /** When it was last moved: about when the checks stopped, if it went out. */
  movedAt: Date;
  /** The last run that tried to; later than `movedAt` while Resend doesn't answer. */
  triedAt: Date;
};

function backMessage(held: StoppedEmailDoc, now: Date): WatchMessage {
  const [title, body] =
    now.getTime() - held.triedAt.getTime() <= RAN_LATELY_MS
      ? ["Your site's checks never stopped", "The email that said so went out by mistake: Resend, which sends your emails, didn't answer the site for an hour."]
      : ["Your site's checks work again", `They had stopped around ${dubaiTime(held.movedAt)}. What happened since reaches you now.`];
  return { title, body, lines: [body], url: adminAlertsHref() };
}

/** Moves the waiting email an hour ahead of `now`, or puts one there; when the last one went out, says how it ended. */
export async function holdStoppedEmail(db: Db, now: Date): Promise<void> {
  const delivery = alertDelivery("hussain");
  const resend = fullAccessResend();
  if (!delivery || !resend) return;

  const states = watchStates<StoppedEmailDoc>(db);
  const held = await states.findOne({ _id: "stopped-email" });
  if (held && now.getTime() - held.movedAt.getTime() < MOVE_EVERY_MS) return;

  const scheduledAt = new Date(now.getTime() + SILENCE_MS).toISOString();
  let ended: WatchMessage | null = null;
  if (held) {
    const back = backMessage(held, now);
    await states.updateOne({ _id: held._id }, { $set: { triedAt: now } });
    const moved = await resend.emails.update({ id: held.emailId, scheduledAt });
    if (!moved.error) {
      await states.updateOne({ _id: held._id }, { $set: { movedAt: now } });
      return;
    }
    // A new one takes its place only once Resend says it doesn't wait any more; else the next run tries again.
    const { data, error } = await resend.emails.get(held.emailId);
    const gone = error ? error.statusCode === 404 : data.last_event !== "scheduled";
    if (!gone) throw new Error(`Resend didn't move it: ${moved.error.message}`);
    if (data && data.last_event !== "canceled") ended = back;
  }

  const placed = await resend.emails.send({ ...delivery, ...checksStoppedEmail(), scheduledAt });
  if (placed.error) throw new Error(`Resend didn't take it: ${placed.error.message}`);
  await states.updateOne({ _id: "stopped-email" }, { $set: { emailId: placed.data.id, movedAt: now, triedAt: now } }, { upsert: true });

  if (ended) await deliverWatchAlert(await keepWatchNews(db, `watch:back:${held!.emailId}`, ended, now), "security", now);
}
