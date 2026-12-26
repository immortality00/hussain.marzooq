import { identityRefusal, requestDevice } from "@/app/api/_lib/admin-identity";
import { noStoreJson } from "@/app/api/_lib/common";
import { requireAdminObjectId } from "@/app/api/_lib/admin-route";
import { readJsonObject } from "@/app/api/_lib/json-body";
import { SECURITY_PLACE } from "@/lib/alerts";
import { loadAdminSecurity } from "@/lib/server/admin-security-state";
import { recordChange } from "@/lib/server/alerts/records";
import { getDb } from "@/lib/server/db";
import { listPasskeys, removePasskey } from "@/lib/server/passkeys";

export const dynamic = "force-dynamic";

/** Removes a passkey once Face ID / Touch ID (or the password) confirms it's you; the last one stays. */
export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await requireAdminObjectId(ctx);
  if (guard instanceof Response) return guard;
  const body = await readJsonObject(req, 16 * 1024);
  const refusal = await identityRefusal(req, body?.identity);
  if (refusal) return refusal;

  const name = (await listPasskeys()).find((passkey) => passkey.id === String(guard.oid))?.name ?? "A passkey";
  const outcome = await removePasskey(guard.oid);
  if (outcome === "missing") return noStoreJson({ ok: false, error: "This passkey is already gone." }, { status: 404 });
  if (outcome === "last") return noStoreJson({ ok: false, error: "The last passkey can't be removed." }, { status: 409 });

  const device = requestDevice(req);
  await recordChange(await getDb(), { title: `Passkey removed: ${name}`, body: `It can't sign in to your admin any more. You removed it on ${device}.`, links: [SECURITY_PLACE], by: device }, new Date());
  return noStoreJson({ ok: true, security: await loadAdminSecurity() });
}
