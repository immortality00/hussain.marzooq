import { readRoyaltiesWaiting } from "@/lib/client/nft-admin-api";
import type { ExtraCall } from "@/lib/client/tezos-wallet";
import { forwardWrappedCall } from "@/lib/nft/contract-calls";
import { wrappedText } from "@/lib/nft/wallet-balance";

// objkt pays some royalties in its wrapped tez, and a contract can't send a token on by itself: they wait in the payout
// contract until a wallet that controls it signs. So they go along with the next thing he signs for an artwork
// (Hussain, 2026-12-25: "why do i have to do this manually ? why it's not happening automatically ?").

/** An artwork's step never waits longer than this for them, nor fails because of them. */
const READ_FOR_MS = 3_000;

/** The call that sends the waiting royalties to the payout wallet; null when none wait, or that can't be read now. */
export async function royaltiesAlong(): Promise<ExtraCall | null> {
  try {
    const { waitingMutez, signers } = await readRoyaltiesWaiting(READ_FOR_MS);
    if (!(waitingMutez > 0)) return null;
    const amount = wrappedText(waitingMutez);
    return {
      call: forwardWrappedCall(waitingMutez),
      signers,
      asking: `It also sends ${amount} in royalties to your payout wallet.`,
      done: `${amount} in royalties went to your payout wallet.`,
    };
  } catch {
    return null;
  }
}
