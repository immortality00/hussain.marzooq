import { adminWrite, setAdminSlice } from "@/lib/client/admin-store";
import type { AdminAlerts, AlertAction, BulkAlertAction } from "@/lib/alerts";
import type { IdentityAnswer } from "@/lib/client/admin-security-api";

// The Alerts screen's requests. Each answers with the screen's data, which replaces the phone's copy.

type Reply = { error?: string; alerts?: AdminAlerts; done?: string[]; failed?: { id: string; error: string }[] } | null;

async function postAlerts(url: string, body: unknown): Promise<NonNullable<Reply>> {
  const res = await adminWrite(
    url,
    { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
    ["alerts"]
  );
  const json = (await res.json().catch(() => null)) as Reply;
  if (!res.ok) throw Object.assign(new Error(json?.error ?? `Request failed (${res.status}).`), { alerts: json?.alerts ?? null });
  return json ?? {};
}

const alertsRequest = async (url: string, body: unknown) => (await postAlerts(url, body)).alerts ?? null;

const alertUrl = (id: string) => `/api/admin/alerts/${encodeURIComponent(id)}`;

/** An answer to an alert, with Face ID / Touch ID (or the password) for the server to check. */
export function answerAlert(id: string, action: AlertAction, note: string, identity: IdentityAnswer) {
  return alertsRequest(alertUrl(id), { action, note, identity });
}

/** The same answer to several alerts, with one Face ID / Touch ID (or the password). */
export async function answerAlerts(ids: string[], action: BulkAlertAction, identity: IdentityAnswer) {
  const reply = await postAlerts("/api/admin/alerts/bulk", { ids, action, identity });
  return { done: reply.done ?? [], failed: reply.failed ?? [], alerts: reply.alerts ?? null };
}

/** An alert opened: read, and still open until he archives it. */
export function markAlertRead(id: string) {
  return alertsRequest(alertUrl(id), { action: "view" });
}

/** An alert he read, unread again. */
export function markAlertUnread(id: string) {
  return alertsRequest(alertUrl(id), { action: "unread" });
}

/** Several alerts he chose, unread again: the ids that took it, why the rest didn't, and the screen's data. */
export async function markAlertsUnread(ids: string[]) {
  const reply = await postAlerts("/api/admin/alerts/unread", { ids });
  return { done: reply.done ?? [], failed: reply.failed ?? [], alerts: reply.alerts ?? null };
}

/** Every unread piece of news read at once. */
export function markAllNewsRead() {
  return alertsRequest("/api/admin/alerts/viewed", {});
}

const reading = new Set<string>();

/** The alerts about a row he opened, read: at once on the phone — so their badges go the moment the row opens — and
 * then on the server, whose answer replaces the phone's copy. One the server didn't mark comes back unread with the
 * next data check, and is read again while its row is open. */
export function readAlertsAbout(ids: string[]) {
  const fresh = ids.filter((id) => !reading.has(id));
  if (!fresh.length) return;
  fresh.forEach((id) => reading.add(id));
  const at = new Date().toISOString();
  const marked = new Set(fresh);
  setAdminSlice("alerts", (alerts) => ({
    ...alerts,
    open: alerts.open.map((alert) => (marked.has(alert.id) && !alert.readAt ? { ...alert, readAt: at } : alert)),
  }));
  void alertsRequest("/api/admin/alerts/viewed", { ids: fresh })
    .then((alerts) => {
      if (alerts) setAdminSlice("alerts", alerts);
    })
    .catch(() => {})
    .finally(() => fresh.forEach((id) => reading.delete(id)));
}

/** The newer alerts a refusal came back with, when it carried them. */
export function alertsOfError(error: unknown): AdminAlerts | null {
  return (error as { alerts?: AdminAlerts | null } | null)?.alerts ?? null;
}
