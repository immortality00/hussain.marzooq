import { identityRefusal, requestDevice } from "@/app/api/_lib/admin-identity";
import { noStoreJson } from "@/app/api/_lib/common";
import { readJsonObject } from "@/app/api/_lib/json-body";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { requireAdminOr401 } from "@/lib/auth/admin";
import { BULK_ACTIONS, type BulkAlertAction } from "@/lib/alerts";
import { actOnAlerts } from "@/lib/server/alerts/actions";
import { loadAdminAlerts } from "@/lib/server/alerts/read";
import { getDb } from "@/lib/server/db";
import { alertIdsOf } from "../_lib/alert-ids";

export const dynamic = "force-dynamic";

/** As many as the Alerts screen lists at once. */
const MAX_IDS = 300;

const isBulkAction = (value: unknown): value is BulkAlertAction => BULK_ACTIONS.includes(value as BulkAlertAction);

/**
 * The same answer — archive, or restore — to several alerts, with one Face ID / Touch ID (or the password) for all,
 * each kept in its own history with the device. Answers with what took it, why the rest didn't, and the Alerts
 * screen's data.
 */
async function handlePost(req: Request) {
  const deny = await requireAdminOr401();
  if (deny) return deny;
  const body = await readJsonObject(req, 16 * 1024);
  const action = body?.action;
  if (!isBulkAction(action)) return noStoreJson({ ok: false, error: "Choose what to do with the alerts." }, { status: 400 });
  const ids = alertIdsOf(body?.ids, MAX_IDS);
  if (!ids) return noStoreJson({ ok: false, error: `Choose between 1 and ${MAX_IDS} alerts.` }, { status: 400 });

  const refusal = await identityRefusal(req, body?.identity);
  if (refusal) return refusal;

  const db = await getDb();
  const { done, failed } = await actOnAlerts(db, ids, { action, note: null, by: requestDevice(req) }, new Date());
  return noStoreJson({ ok: true, done, failed, alerts: await loadAdminAlerts(db) });
}

export const POST = withRouteErrors(handlePost);
