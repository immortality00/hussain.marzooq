import type { AuthenticationResponseJSON } from "@simplewebauthn/server";
import { verifyAdminPassword } from "@/lib/auth/admin";
import { deviceLabelOf } from "@/lib/device-label";
import { takeIdentityChallenge } from "@/lib/server/admin-security";
import { verifyPasskeyAnswer } from "@/lib/server/passkeys";
import { clearFixedWindowRateLimit, consumeFixedWindowRateLimit } from "@/lib/server/request-guards";
import { isRecord, noStoreJson } from "./common";
import { getClientAddress } from "./public-form-security";

// "Confirm it's you", checked by the server with the change it guards (the sign-in approval's pattern): the change's
// body carries `identity` — a Face ID / Touch ID answer to the challenge from /api/admin/security/confirm-identity/
// options, used once, or the password. Wrong passwords count against adding a passkey's limit (5 in 15 minutes): each
// attempt is counted first, and a right one clears the count, as sign-in does — so every change can ask, and only
// guessing locks. A passkey answer can't be guessed, so its limit only bounds the work.

const WINDOW_MS = 15 * 60_000;

/** Null when it's you; else the answer to send back, with why not. */
export async function identityRefusal(req: Request, identity: unknown): Promise<Response | null> {
  const refuse = (status: number, error: string) => noStoreJson({ ok: false, error }, { status });
  const passkey = isRecord(identity) && isRecord(identity.response) && typeof identity.response.id === "string";
  const limit = await consumeFixedWindowRateLimit({
    bucket: passkey ? "admin-identity" : "admin-step-up",
    key: getClientAddress(req.headers),
    limit: passkey ? 60 : 5,
    windowMs: WINDOW_MS,
  });
  if (limit.limited) return refuse(429, "Too many attempts. Try again later.");

  if (passkey) {
    const challenge = await takeIdentityChallenge();
    if (!challenge) return refuse(400, "Face ID / Touch ID took too long. Try again.");
    const answer = (identity as { response: unknown }).response as AuthenticationResponseJSON;
    return (await verifyPasskeyAnswer(answer, challenge)) ? null : refuse(403, "The passkey was not accepted.");
  }

  const password = isRecord(identity) && typeof identity.password === "string" ? identity.password.trim() : "";
  if (!password) return refuse(400, "Confirm it's you first.");
  if (!verifyAdminPassword(password)) return refuse(403, "Wrong password.");
  await clearFixedWindowRateLimit({ bucket: "admin-step-up", key: getClientAddress(req.headers) });
  return null;
}

/** The device a guarded change came from, for the alert history. */
export function requestDevice(req: Request): string {
  return deviceLabelOf(req.headers.get("user-agent"));
}
