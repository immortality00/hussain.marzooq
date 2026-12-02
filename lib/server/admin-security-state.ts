import { listPasskeys } from "./passkeys";
import { listPendingSignIns } from "./sign-in-requests";
import { loadWatchStatus } from "./watch/state";

/** The dashboard's Security card and the Approve sign-in screen: passkeys, sign-ins waiting for approval, and how the
 * scheduled watch of the contracts and domains is doing. */
export async function loadAdminSecurity() {
  const [passkeys, signIns, watch] = await Promise.all([listPasskeys(), listPendingSignIns(), loadWatchStatus()]);
  return { passkeys, signIns, watch };
}

export type AdminSecurity = Awaited<ReturnType<typeof loadAdminSecurity>>;
