import type { Db } from "mongodb";
import type { AlertPage } from "@/lib/alerts";
import { readAlertsAt, readAlertsByKey } from "@/lib/server/alerts/actions";
import { requestDevice } from "./admin-identity";

// Acting on something an alert is about — answering an inquiry, approving a review, deciding a removal request,
// publishing a draft, finishing a mint — reads that alert: he has seen it. Never fails the action itself.

async function quietly(task: () => Promise<number>) {
  try {
    await task();
  } catch (error) {
    console.error(`[alerts] not marked as read: ${error instanceof Error ? error.message : String(error)}`);
  }
}

export function readRowAlerts(req: Request, db: Db, page: AlertPage, row: string) {
  return quietly(() => readAlertsAt(db, page, row, requestDevice(req), new Date()));
}

export function readKeyAlerts(req: Request, db: Db, keys: string[]) {
  return quietly(() => readAlertsByKey(db, keys, requestDevice(req), new Date()));
}
