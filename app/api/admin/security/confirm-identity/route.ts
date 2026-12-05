import { requireAdminOr401 } from "@/lib/auth/admin";
import { identityRefusal } from "@/app/api/_lib/admin-identity";
import { noStoreJson } from "@/app/api/_lib/common";
import { readJsonObject } from "@/app/api/_lib/json-body";

export const dynamic = "force-dynamic";

/**
 * Confirms it's you before an action the server can't check itself — a listing under the collection's Minimum price,
 * which the wallet sends to the chain: a Face ID / Touch ID answer to the stored challenge, or the password. Changes
 * the server makes carry the same answer with them instead (app/api/_lib/admin-identity.ts).
 */
export async function POST(req: Request) {
  const deny = await requireAdminOr401();
  if (deny) return deny;
  const refusal = await identityRefusal(req, await readJsonObject(req, 8 * 1024));
  return refusal ?? noStoreJson({ ok: true });
}
