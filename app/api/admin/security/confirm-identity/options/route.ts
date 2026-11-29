import { requireAdminOr401 } from "@/lib/auth/admin";
import { noStoreJson } from "@/app/api/_lib/common";
import { saveIdentityChallenge } from "@/lib/server/admin-security";
import { countPasskeys, passkeyAuthenticationOptions } from "@/lib/server/passkeys";

export const dynamic = "force-dynamic";

/** How to confirm it's you: Face ID / Touch ID when a passkey exists, else the password. */
export async function POST() {
  const deny = await requireAdminOr401();
  if (deny) return deny;

  if ((await countPasskeys()) === 0) return noStoreJson({ ok: true, method: "password" });
  const options = await passkeyAuthenticationOptions();
  await saveIdentityChallenge(options.challenge);
  return noStoreJson({ ok: true, method: "passkey", options });
}
