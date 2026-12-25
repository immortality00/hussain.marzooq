"use client";

import { AdminButton } from "@/components/admin/AdminButton";
import { forwardWrappedCall } from "@/lib/nft/contract-calls";
import { wrappedText } from "@/lib/nft/wallet-balance";
import type { ContractsState } from "@/lib/server/nft-contracts-state";
import { voterOf } from "../lib/wallet-changes";
import { ChainFact } from "./ChainRow";
import type { ChainAction } from "./useChainAction";

type Payout = ContractsState["payout"];

/** Royalties a marketplace paid in objkt's wrapped tez: they wait in the payout contract, which passes only tez on by
 * itself. Yellow, as the watch's alert about them. */
export function RoyaltiesFact({ payout }: { payout: Payout }) {
  if (!(payout.wrappedMutez > 0)) return null;
  return (
    <ChainFact mono attention="warning">
      {wrappedText(payout.wrappedMutez)} waiting
    </ChainFact>
  );
}

/** Sends them on, for the admin wallet or the guardian; the contract can send them nowhere but the payout wallet. */
export function RoyaltiesWaiting({ payout, me, action }: { payout: Payout; me: string | null; action: ChainAction }) {
  const { wrappedMutez } = payout;
  if (!(wrappedMutez > 0) || voterOf({ admin: payout.administrator, guardian: payout.guardian }, me) === null) return null;
  const amount = wrappedText(wrappedMutez);
  return (
    <AdminButton
      size="sm"
      variant="solid"
      disabled={action.busy}
      onClick={() => void action.run({ question: null, calls: () => [forwardWrappedCall(wrappedMutez)], done: `${amount} sent to the payout wallet.` })}
    >
      Send {amount} to the payout wallet
    </AdminButton>
  );
}
