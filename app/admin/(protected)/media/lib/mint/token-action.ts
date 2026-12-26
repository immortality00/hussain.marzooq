import { followAdminOperation, OperationNotSeen, refreshMintedToken, type TokenRefresh } from "@/lib/client/nft-admin-api";
import { royaltiesAlong } from "@/lib/client/royalties-along";
import { sendCalls, type ExtraCall } from "@/lib/client/tezos-wallet";
import type { ContractCall } from "@/lib/nft/contract-calls";
import { chainFailure } from "@/lib/nft/contract-errors";

export type TokenActionResult =
  /** `along`: what went with it (royalties sent on to the payout wallet), for the message once it is done. */
  | { ok: true; refreshed: TokenRefresh; hash: string; along: string | null }
  /** `unseen`: sent, but the chain hadn't shown it in 4 minutes — it may still land, so it isn't "not done". */
  | { ok: false; error: string; cancelled: boolean; unseen?: boolean };

/**
 * One wallet approval for a minted artwork's calls — with any royalties waiting to be sent on — then, once the chain
 * has applied it (as TzKT shows it), the site's copy of the token is read again from the chain. `onAsking` fires as the
 * wallet opens, `onSent` when it has sent it.
 */
export async function runTokenAction(
  mediaId: string,
  calls: ContractCall[],
  { onAsking, onSent }: { onAsking?: (extra: ExtraCall | null) => void; onSent?: () => void } = {}
): Promise<TokenActionResult> {
  try {
    const sent = await sendCalls(calls, { extra: royaltiesAlong(), onAsking });
    onSent?.();
    await followAdminOperation(sent.hash);
    return { ok: true, refreshed: await refreshMintedToken(mediaId, sent.hash), hash: sent.hash, along: sent.extra?.done ?? null };
  } catch (error) {
    if (error instanceof OperationNotSeen) return { ok: false, error: error.message, cancelled: false, unseen: true };
    const failure = chainFailure(error);
    return { ok: false, error: failure.text, cancelled: failure.cancelled };
  }
}
