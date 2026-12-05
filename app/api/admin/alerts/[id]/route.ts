import { identityRefusal, requestDevice } from "@/app/api/_lib/admin-identity";
import { requireAdminObjectId } from "@/app/api/_lib/admin-route";
import { noStoreJson } from "@/app/api/_lib/common";
import { readJsonObject } from "@/app/api/_lib/json-body";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { ALERT_ACTIONS, NOTE_MAX, type AlertAction } from "@/lib/alerts";
import { actOnAlert, unreadAlert, viewAlert } from "@/lib/server/alerts/actions";
import { loadAdminAlerts } from "@/lib/server/alerts/read";
import { getDb } from "@/lib/server/db";

export const dynamic = "force-dynamic";

const isAction = (value: unknown): value is AlertAction => ALERT_ACTIONS.includes(value as AlertAction);

/**
 * An answer to one alert — a note, its status, archive, restore — once Face ID / Touch ID (or the password) confirms
 * it's you, kept in its history with the device. `view` (the alert opened: read, not archived) and `unread` (read,
 * made unread again) need neither. Answers with the Alerts screen's data.
 */
async function handlePost(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await requireAdminObjectId(ctx);
  if (guard instanceof Response) return guard;
  const body = await readJsonObject(req, 16 * 1024);
  const action = body?.action;
  const db = await getDb();
  const device = requestDevice(req);
  const now = new Date();

  if (action === "view") {
    await viewAlert(db, guard.oid, device, now);
    return noStoreJson({ ok: true, alerts: await loadAdminAlerts(db) });
  }
  if (action === "unread") {
    const result = await unreadAlert(db, guard.oid, device, now);
    if (!result.ok) return noStoreJson({ ok: false, error: result.error, alerts: await loadAdminAlerts(db) }, { status: result.status });
    return noStoreJson({ ok: true, alerts: await loadAdminAlerts(db) });
  }
  if (!isAction(action)) return noStoreJson({ ok: false, error: "Choose what to do with the alert." }, { status: 400 });
  const note = typeof body?.note === "string" ? body.note.trim() : "";
  if (note.length > NOTE_MAX) return noStoreJson({ ok: false, error: `Keep the note under ${NOTE_MAX} characters.` }, { status: 400 });

  const refusal = await identityRefusal(req, body?.identity);
  if (refusal) return refusal;

  const result = await actOnAlert(db, guard.oid, { action, note: note || null, by: device }, now);
  if (!result.ok) return noStoreJson({ ok: false, error: result.error, alerts: await loadAdminAlerts(db) }, { status: result.status });
  return noStoreJson({ ok: true, alerts: await loadAdminAlerts(db) });
}

export const POST = withRouteErrors(handlePost);
