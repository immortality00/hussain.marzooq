import { requestDevice } from "@/app/api/_lib/admin-identity";
import { noStoreJson } from "@/app/api/_lib/common";
import { readJsonObject } from "@/app/api/_lib/json-body";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { requireAdminOr401 } from "@/lib/auth/admin";
import { unreadAlerts } from "@/lib/server/alerts/actions";
import { loadAdminAlerts } from "@/lib/server/alerts/read";
import { getDb } from "@/lib/server/db";
import { alertIdsOf } from "../_lib/alert-ids";

export const dynamic = "force-dynamic";

/** As many as the Alerts screen lists at once. */
const MAX_IDS = 300;

/**
 * Several alerts he chose, unread again — no Face ID, like opening them — each kept in its own history with the
 * device. Answers with those that took it, why the rest didn't (archived, or gone), and the Alerts screen's data.
 */
async function handlePost(req: Request) {
  const deny = await requireAdminOr401();
  if (deny) return deny;
  const body = await readJsonObject(req, 16 * 1024);
  const ids = alertIdsOf(body?.ids, MAX_IDS);
  if (!ids) return noStoreJson({ ok: false, error: `Choose between 1 and ${MAX_IDS} alerts.` }, { status: 400 });
  const db = await getDb();
  const { done, failed } = await unreadAlerts(db, ids, requestDevice(req), new Date());
  return noStoreJson({ ok: true, done, failed, alerts: await loadAdminAlerts(db) });
}

export const POST = withRouteErrors(handlePost);
