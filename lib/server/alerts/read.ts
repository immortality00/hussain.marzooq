import type { Db } from "mongodb";
import { alertPlaceOf, type AdminAlerts, type AlertItem } from "@/lib/alerts";
import { getDb } from "@/lib/server/db";
import { alertRecords, type AlertDoc } from "./records";

// The Alerts screen's data, in the admin snapshot: every open alert and the newest closed ones. Nothing in it depends on
// the time it is read, so the snapshot stays "unchanged" until an alert changes.

const OPEN_LIMIT = 300;
const ARCHIVE_LIMIT = 100;

const iso = (value: Date | null) => (value ? value.toISOString() : null);

export function alertItemOf(doc: AlertDoc): AlertItem {
  return {
    id: String(doc._id),
    severity: doc.severity,
    source: doc.source,
    title: doc.title,
    body: doc.body,
    lines: doc.lines,
    links: doc.links,
    place: doc.place ?? alertPlaceOf(doc.links),
    state: doc.state,
    repeats: doc.repeats,
    normalAt: iso(doc.normalAt),
    readAt: iso(doc.readAt ?? null),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
    closedAt: iso(doc.closedAt),
    steps: doc.steps.map((step) => ({ at: step.at.toISOString(), kind: step.kind, by: step.by, note: step.note })),
  };
}

export async function loadAdminAlerts(db?: Db): Promise<AdminAlerts> {
  const records = alertRecords(db ?? (await getDb()));
  const [open, archive] = await Promise.all([
    records.find({ state: { $ne: "closed" } }).sort({ updatedAt: -1, _id: -1 }).limit(OPEN_LIMIT).toArray(),
    records.find({ state: "closed" }).sort({ closedAt: -1, _id: -1 }).limit(ARCHIVE_LIMIT).toArray(),
  ]);
  return { open: open.map(alertItemOf), archive: archive.map(alertItemOf) };
}
