import { ObjectId, type Db } from "mongodb";
import { alertPlaceOf, type AlertLink, type AlertPlace, type AlertSeverity, type AlertSource, type AlertState, type AlertStepKind } from "@/lib/alerts";

// The alerts' records, in "admin_alerts": one per alert, with its history. An alert stays one record while it is open —
// the same problem found again adds to it — and a unique index on `openKey` (the key, held only while open) keeps it so.
// Nothing in it is an asset; the daily backup keeps it.

export type AlertStepDoc = { at: Date; kind: AlertStepKind; by: string | null; note: string | null };

export type AlertDoc = {
  _id: ObjectId;
  /** What makes two alerts the same problem: a finding's key, a contract operation's hash, a sign-in request. */
  key: string;
  openKey?: string;
  severity: AlertSeverity;
  source: AlertSource;
  title: string;
  body: string;
  lines: string[];
  links: AlertLink[];
  /** The row or card it is about (lib/admin-links.ts, from its links), so a page can read the alerts about one row. */
  place?: AlertPlace | null;
  state: AlertState;
  repeats: number;
  normalAt: Date | null;
  /** When he last opened it; null while unread — new, or seen again or back to normal since (absent: unread). */
  readAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
  closedAt: Date | null;
  steps: AlertStepDoc[];
};

export const alertRecords = (db: Db) => db.collection<AlertDoc>("admin_alerts");

export type AlertInput = {
  key: string;
  severity: AlertSeverity;
  source: AlertSource;
  title: string;
  body: string;
  lines: string[];
  links: AlertLink[];
  /** The device it came from (a refused sign-in's, his own change's); null for the watch. */
  by?: string | null;
};

export const alertStep = (kind: AlertStepKind, at: Date, by: string | null = null, note: string | null = null): AlertStepDoc => ({
  at,
  kind,
  by,
  note,
});

/** Fields that archive an alert; `$unset` frees its key for the next one. */
export function closing(now: Date) {
  return { $set: { state: "closed" as const, closedAt: now, updatedAt: now }, $unset: { openKey: "" as const } };
}

/** The same problem again this soon is a send retried, not news. */
const QUIET_MS = 60 * 60_000;

const isDuplicateKey = (error: unknown) => (error as { code?: unknown } | null)?.code === 11000;

/**
 * Keeps an alert, or — while one with its key is open — adds "seen again" to that one, unread again (not twice within
 * an hour, unless it had gone back to normal). `once`: an event that happens once (a contract operation, a refused sign-in, a change of
 * his) — its key on any alert, open or closed, means it is kept already. `fresh` is true for a new record.
 */
export async function raiseAlert(db: Db, input: AlertInput, now: Date, { once = false } = {}): Promise<{ id: string; fresh: boolean }> {
  const records = alertRecords(db);
  const existing = await records.findOne(once ? { key: input.key } : { openKey: input.key });
  const { by = null, key, ...rest } = input;
  const fields = { ...rest, place: alertPlaceOf(rest.links) };
  if (existing) {
    const last = existing.steps[existing.steps.length - 1];
    const quiet = last && last.kind !== "normal" && now.getTime() - new Date(last.at).getTime() < QUIET_MS;
    if (!once && !quiet) {
      await records.updateOne(
        { _id: existing._id },
        { $set: { ...fields, normalAt: null, readAt: null, updatedAt: now }, $inc: { repeats: 1 }, $push: { steps: alertStep("again", now, by) } }
      );
    }
    return { id: String(existing._id), fresh: false };
  }

  try {
    const { insertedId } = await records.insertOne({
      key,
      openKey: key,
      ...fields,
      state: "open",
      repeats: 0,
      normalAt: null,
      readAt: null,
      createdAt: now,
      updatedAt: now,
      closedAt: null,
      steps: [alertStep("found", now, by)],
    } as AlertDoc);
    return { id: String(insertedId), fresh: true };
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    const other = await records.findOne({ openKey: key });
    if (!other) throw error;
    return { id: String(other._id), fresh: false };
  }
}

/**
 * A finding that still stands, a day on: "seen again" on its open alert. When he archived that alert while the finding
 * stood (a change he expected), it is not raised again until the finding goes and comes back: "answered".
 */
export async function remindAlert(db: Db, input: AlertInput, since: Date, now: Date): Promise<{ id: string } | "answered"> {
  const records = alertRecords(db);
  if (!(await records.findOne({ openKey: input.key }))) {
    const answered = await records.findOne({ key: input.key, state: "closed", closedAt: { $gte: since } });
    if (answered) return "answered";
  }
  return raiseAlert(db, input, now);
}

/**
 * A finding gone, a check working again: the open alert is marked back to normal, unread again, and stays open —
 * nothing is archived but by him. `read` with `by`: put right by his own change (a page given its image), so there is
 * nothing new to read. The alert's id, or null when none was open.
 */
export async function clearAlert(
  db: Db,
  key: string,
  now: Date,
  { read = false, by = null }: { read?: boolean; by?: string | null } = {}
): Promise<string | null> {
  const records = alertRecords(db);
  const open = await records.findOne({ openKey: key });
  if (!open) return null;
  if (!open.normalAt) {
    await records.updateOne(
      { _id: open._id },
      { $set: { normalAt: now, readAt: read ? now : null, updatedAt: now }, $push: { steps: alertStep("normal", now, by) } }
    );
  }
  return String(open._id);
}

/** One of his own guarded changes, kept as news — unread until he opens it — with the device it was made on. */
export async function recordChange(
  db: Db,
  change: { title: string; body: string; links: AlertLink[]; by: string },
  now: Date
): Promise<void> {
  try {
    await raiseAlert(
      db,
      { key: `change:${new ObjectId().toHexString()}`, severity: "news", source: "you", lines: [change.body], ...change },
      now,
      { once: true }
    );
  } catch (error) {
    console.error(`[alerts] change “${change.title}” not kept: ${error instanceof Error ? error.message : String(error)}`);
  }
}
