import type { Db, Filter, ObjectId } from "mongodb";
import { alertActions, type AlertAction, type AlertPage } from "@/lib/alerts";
import { alertRecords, alertStep, closing, type AlertDoc } from "./records";

// His answers to an alert, each kept in its history with the device and his note. The routes check Face ID / Touch ID
// (or the password) first; opening an alert — reading it — needs neither, and keeps it where it is.

export type AlertActionResult = { ok: true } | { ok: false; status: 404 | 409; error: string };

export async function actOnAlert(
  db: Db,
  id: ObjectId,
  answer: { action: AlertAction; note: string | null; by: string },
  now: Date
): Promise<AlertActionResult> {
  const records = alertRecords(db);
  const alert = await records.findOne({ _id: id });
  if (!alert) return { ok: false, status: 404, error: "This alert is gone." };
  const { action, note, by } = answer;
  if (!alertActions(alert).includes(action)) return { ok: false, status: 409, error: "This alert can't take that now." };
  if (action === "note" && !note) return { ok: false, status: 409, error: "Write the note first." };

  // Each change is made only if the alert is still as it was read, so two devices can't both close it.
  const still = { _id: id, state: alert.state };
  let changed: number;
  if (action === "note") {
    changed = (await records.updateOne(still, { $set: { updatedAt: now }, $push: { steps: alertStep("note", now, by, note) } })).matchedCount;
  } else if (action === "investigating" || action === "open") {
    changed = (
      await records.updateOne(still, {
        $set: { state: action, updatedAt: now },
        $push: { steps: alertStep(action === "open" ? "opened" : "investigating", now, by, note) },
      })
    ).matchedCount;
  } else if (action === "restore") {
    if (await records.findOne({ openKey: alert.key })) return { ok: false, status: 409, error: "A newer alert about this is open." };
    changed = (
      await records.updateOne(still, {
        $set: { state: "open", closedAt: null, openKey: alert.key, readAt: now, updatedAt: now },
        $push: { steps: alertStep("restored", now, by, note) },
      })
    ).matchedCount;
  } else {
    changed = (await records.updateOne(still, { ...closing(now), $push: { steps: alertStep("archived", now, by, note) } })).matchedCount;
  }
  return changed ? { ok: true } : { ok: false, status: 409, error: "This alert changed meanwhile. Look again." };
}

/** The same answer to several alerts at once (one Face ID for all): each one that took it, and why the rest didn't. */
export async function actOnAlerts(
  db: Db,
  ids: ObjectId[],
  answer: { action: AlertAction; note: string | null; by: string },
  now: Date
): Promise<{ done: string[]; failed: { id: string; error: string }[] }> {
  const done: string[] = [];
  const failed: { id: string; error: string }[] = [];
  for (const id of ids) {
    const result = await actOnAlert(db, id, answer, now);
    if (result.ok) done.push(String(id));
    else failed.push({ id: String(id), error: result.error });
  }
  return { done, failed };
}

const UNREAD = { state: { $ne: "closed" as const }, readAt: null };

/** Opening an open alert is reading it: bold and the dot go, and it stays open until he archives it. Read again once
 * the watch sees it again or it goes back to normal. */
export async function viewAlert(db: Db, id: ObjectId, by: string, now: Date): Promise<void> {
  await alertRecords(db).updateOne({ _id: id, ...UNREAD }, { $set: { readAt: now }, $push: { steps: alertStep("viewed", now, by) } });
}

/** An open alert he read, unread again: bold with the dot and counted everywhere, until he opens it or the thing it is
 * about. An archived alert has nothing to be unread for. */
export async function unreadAlert(db: Db, id: ObjectId, by: string, now: Date): Promise<AlertActionResult> {
  const records = alertRecords(db);
  const alert = await records.findOne({ _id: id });
  if (!alert) return { ok: false, status: 404, error: "This alert is gone." };
  if (alert.state === "closed") return { ok: false, status: 409, error: "This alert is archived." };
  if (!alert.readAt) return { ok: true };
  await records.updateOne(
    { _id: id, state: { $ne: "closed" }, readAt: { $ne: null } },
    { $set: { readAt: null }, $push: { steps: alertStep("unread", now, by) } }
  );
  return { ok: true };
}

/** Several alerts he chose, unread again — those already unread stay as they are; an archived or gone one is named. */
export async function unreadAlerts(
  db: Db,
  ids: ObjectId[],
  by: string,
  now: Date
): Promise<{ done: string[]; failed: { id: string; error: string }[] }> {
  const records = alertRecords(db);
  const found = new Map(
    (await records.find({ _id: { $in: ids } }).project<{ _id: ObjectId; state: AlertDoc["state"] }>({ state: 1 }).toArray()).map((doc) => [
      String(doc._id),
      doc.state,
    ])
  );
  const done: string[] = [];
  const failed: { id: string; error: string }[] = [];
  for (const id of ids.map(String)) {
    const state = found.get(id);
    if (!state) failed.push({ id, error: "This alert is gone." });
    else if (state === "closed") failed.push({ id, error: "This alert is archived." });
    else done.push(id);
  }
  if (done.length) {
    await records.updateMany(
      { _id: { $in: ids.filter((id) => done.includes(String(id))) }, state: { $ne: "closed" }, readAt: { $ne: null } },
      { $set: { readAt: null }, $push: { steps: alertStep("unread", now, by) } }
    );
  }
  return { done, failed };
}

async function readWhere(db: Db, filter: Filter<AlertDoc>, by: string | null, now: Date): Promise<number> {
  const result = await alertRecords(db).updateMany(
    { ...filter, ...UNREAD },
    { $set: { readAt: now }, $push: { steps: alertStep("viewed", now, by) } }
  );
  return result.modifiedCount;
}

/** Every unread piece of news read at once (sales, listings, his own changes) — never a serious alert or one to look
 * at, which he opens one by one. */
export function viewAllNews(db: Db, by: string, now: Date): Promise<number> {
  return readWhere(db, { severity: "news" }, by, now);
}

/** Several alerts opened at once: those about a row he opened (an inquiry, a review, a draft). */
export function viewAlerts(db: Db, ids: ObjectId[], by: string, now: Date): Promise<number> {
  return readWhere(db, { _id: { $in: ids } }, by, now);
}

/** Acting on a row reads the alerts about it — answering an inquiry or a review, deciding a removal request,
 * publishing a draft: he has seen it. */
export function readAlertsAt(db: Db, page: AlertPage, row: string, by: string | null, now: Date): Promise<number> {
  return readWhere(db, { "place.page": page, "place.row": row }, by, now);
}

/** The same, by the alerts' keys: a mint finished or discarded (its row is the card of unfinished mints). */
export function readAlertsByKey(db: Db, keys: string[], by: string | null, now: Date): Promise<number> {
  return readWhere(db, { key: { $in: keys } }, by, now);
}
