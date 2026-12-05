import { requireAdminOr401 } from "@/lib/auth/admin";
import { identityRefusal, requestDevice } from "@/app/api/_lib/admin-identity";
import { isRecord, noStoreJson, parseObjectId } from "@/app/api/_lib/common";
import { readJsonObject } from "@/app/api/_lib/json-body";
import { adminDashboardHref } from "@/lib/admin-links";
import { parsePushSubscription } from "@/lib/push-subscription";
import { recordChange } from "@/lib/server/alerts/records";
import { getDb } from "@/lib/server/db";
import {
  isPushConfigured,
  pushDeviceLabelOf,
  removePushDevice,
  removePushSubscription,
  savePushSubscription,
} from "@/lib/server/push";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const deny = await requireAdminOr401();
  if (deny) return deny;

  if (!isPushConfigured()) {
    return noStoreJson({ ok: false, error: "Push is not configured on the server." }, { status: 503 });
  }

  const body = (await req.json().catch(() => null)) as unknown;
  if (!isRecord(body)) {
    return noStoreJson({ ok: false, error: "Invalid body." }, { status: 400 });
  }

  const subscription = parsePushSubscription(body.subscription);
  if (!subscription) {
    return noStoreJson({ ok: false, error: "Invalid push subscription." }, { status: 400 });
  }

  await savePushSubscription(subscription, typeof body.label === "string" ? body.label : "");
  return noStoreJson({ ok: true });
}

/**
 * Turns notifications off for a device — this one (by its endpoint) or another in the list (by id) — once Face ID /
 * Touch ID (or the password) confirms it's you: an alert that never arrives is how a quiet attack would go unseen.
 */
export async function DELETE(req: Request) {
  const deny = await requireAdminOr401();
  if (deny) return deny;

  const body = await readJsonObject(req, 16 * 1024);
  if (!body) return noStoreJson({ ok: false, error: "Invalid body." }, { status: 400 });
  const endpoint = typeof body.endpoint === "string" ? body.endpoint.trim() : "";
  const oid = !endpoint && typeof body.id === "string" ? parseObjectId(body.id) : null;
  if (!endpoint && !oid) return noStoreJson({ ok: false, error: "Missing endpoint or id." }, { status: 400 });

  const refusal = await identityRefusal(req, body.identity);
  if (refusal) return refusal;

  const label = await pushDeviceLabelOf(endpoint ? { endpoint } : { id: oid! });
  if (endpoint) await removePushSubscription(endpoint);
  else await removePushDevice(oid!);

  if (label) {
    const device = requestDevice(req);
    await recordChange(
      await getDb(),
      {
        title: endpoint ? "Notifications turned off" : "Device removed from notifications",
        body: `“${label}” no longer gets notifications. ${endpoint ? "Turned off" : "Removed"} on ${device}.`,
        links: [{ label: "Open Notifications", href: adminDashboardHref("notifications") }],
        by: device,
      },
      new Date()
    );
  }
  return noStoreJson({ ok: true });
}
