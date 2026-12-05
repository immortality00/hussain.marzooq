import { NextResponse } from "next/server";
import { currentAdminSession, setAdminSession } from "@/lib/auth/admin";
import { identityRefusal, requestDevice } from "@/app/api/_lib/admin-identity";
import { readJsonObject } from "@/app/api/_lib/json-body";
import { SECURITY_PLACE } from "@/lib/alerts";
import { bumpSessionGeneration } from "@/lib/server/admin-security";
import { recordChange } from "@/lib/server/alerts/records";
import { getDb } from "@/lib/server/db";

export const dynamic = "force-dynamic";

/** Once Face ID / Touch ID (or the password) confirms it's you: ends every session and un-trusts every device, then
 * signs this one back in under the new counter. */
export async function POST(req: Request) {
  const session = await currentAdminSession();
  if (!session) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const body = await readJsonObject(req, 16 * 1024);
  const refusal = await identityRefusal(req, body?.identity);
  if (refusal) return refusal;

  const generation = await bumpSessionGeneration();
  console.warn(`[admin-auth] signed out everywhere (generation ${generation})`);
  const device = requestDevice(req);
  await recordChange(
    await getDb(),
    { title: "Signed out everywhere", body: `Every other device was signed out, from ${device}.`, links: [SECURITY_PLACE], by: device },
    new Date()
  );

  const res = NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  await setAdminSession(res, { remember: session.remember, generation, trust: true });
  return res;
}
