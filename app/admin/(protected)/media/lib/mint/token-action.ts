import { refreshMintedToken, type TokenRefresh } from "@/lib/client/nft-admin-api";
import { sendCalls } from "@/lib/client/tezos-wallet";
import type { ContractCall } from "@/lib/nft/contract-calls";
import { chainFailure } from "@/lib/nft/contract-errors";

export type TokenActionResult = { ok: true; refreshed: TokenRefresh; hash: string } | { ok: false; error: string; cancelled: boolean };

/**
 * One wallet approval for a minted artwork's calls, then, once the chain has applied it, the site's copy
 * of the token is read again from the chain. `onSent` fires when the wallet has sent it.
 */
export async function runTokenAction(
  mediaId: string,
  calls: ContractCall[],
  onSent?: () => void
): Promise<TokenActionResult> {
  try {
    const sent = await sendCalls(calls);
    onSent?.();
    await sent.confirmed();
    return { ok: true, refreshed: await refreshMintedToken(mediaId, sent.hash), hash: sent.hash };
  } catch (error) {
    const failure = chainFailure(error);
    return { ok: false, error: failure.text, cancelled: failure.cancelled };
  }
}
