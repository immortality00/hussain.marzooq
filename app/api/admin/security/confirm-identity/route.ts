import type { AuthenticationResponseJSON } from "@simplewebauthn/server";
import { requireAdminOr401, verifyAdminPassword } from "@/lib/auth/admin";
import { isRecord, noStoreJson } from "@/app/api/_lib/common";
import { readJsonObject } from "@/app/api/_lib/json-body";
import { getClientAddress } from "@/app/api/_lib/public-form-security";
import { takeIdentityChallenge } from "@/lib/server/admin-security";
import { verifyPasskeyAnswer } from "@/lib/server/passkeys";
import { consumeFixedWindowRateLimit } from "@/lib/server/request-guards";

export const dynamic = "force-dynamic";

/**
 * Confirms it's you before an action the site guards (a listing under the collection's Minimum price):
 * a Face ID / Touch ID answer to the stored challenge, or the password. The same limit as adding a passkey.
 */
export async function POST(req: Request) {
  const deny = await requireAdminOr401();
  if (deny) return deny;

  const limit = await consumeFixedWindowRateLimit({
    bucket: "admin-step-up",
    key: getClientAddress(req.headers),
    limit: 5,
    windowMs: 15 * 60 * 1000,
  });
  if (limit.limited) return noStoreJson({ ok: false, error: "Too many attempts. Try again later." }, { status: 429 });

  const body = await readJsonObject(req, 8 * 1024);
  if (isRecord(body?.response) && typeof body.response.id === "string") {
    const challenge = await takeIdentityChallenge();
    if (!challenge) return noStoreJson({ ok: false, error: "Face ID / Touch ID took too long. Try again." }, { status: 400 });
    const verified = await verifyPasskeyAnswer(body.response as unknown as AuthenticationResponseJSON, challenge);
    return verified
      ? noStoreJson({ ok: true })
      : noStoreJson({ ok: false, error: "The passkey was not accepted." }, { status: 401 });
  }

  const password = typeof body?.password === "string" ? body.password.trim() : "";
  if (!password || !verifyAdminPassword(password)) {
    return noStoreJson({ ok: false, error: "Wrong password." }, { status: 401 });
  }
  return noStoreJson({ ok: true });
}
