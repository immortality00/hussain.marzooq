import { requestDevice } from "@/app/api/_lib/admin-identity";
import { noStoreJson } from "@/app/api/_lib/common";
import { readJsonObject } from "@/app/api/_lib/json-body";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { requireAdminOr401 } from "@/lib/auth/admin";
import { viewAlerts, viewAllNews } from "@/lib/server/alerts/actions";
import { loadAdminAlerts } from "@/lib/server/alerts/read";
import { getDb } from "@/lib/server/db";
import { alertIdsOf } from "../_lib/alert-ids";

export const dynamic = "force-dynamic";

const IDS_MAX = 50;

/**
 * Alerts marked as read; they stay open until he archives them. `ids`: those about a row he opened (an inquiry, a
 * review, a draft); without them, every unread piece of news. Answers with the Alerts screen's data.
 */
async function handlePost(req: Request) {
  const deny = await requireAdminOr401();
  if (deny) return deny;
  const body = await readJsonObject(req, 4 * 1024);
  if (!body) return noStoreJson({ ok: false, error: "Send a JSON object." }, { status: 400 });
  const ids = body.ids === undefined ? null : alertIdsOf(body.ids, IDS_MAX);
  if (body.ids !== undefined && !ids) return noStoreJson({ ok: false, error: `Send 1 to ${IDS_MAX} alert ids.` }, { status: 400 });
  const db = await getDb();
  const device = requestDevice(req);
  const now = new Date();
  if (ids) await viewAlerts(db, ids, device, now);
  else await viewAllNews(db, device, now);
  return noStoreJson({ ok: true, alerts: await loadAdminAlerts(db) });
}

export const POST = withRouteErrors(handlePost);
