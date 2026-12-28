"use client";

import { AdminButton } from "@/components/admin/AdminButton";
import { syncAllMintedTokens } from "@/lib/client/nft-admin-api";
import { pauseAllCalls } from "@/lib/nft/contract-calls";
import type { ContractsState } from "@/lib/server/nft-contracts-state";
import { voterOf } from "../lib/wallet-changes";
import { ChainFact } from "./ChainRow";
import type { ChainAction } from "./useChainAction";

/** Whether sales are paused: the sale contract's listings or the offers contract's offers (one switch pauses both). */
export const allSalesPaused = (contracts: ContractsState) => contracts.sale.paused || contracts.offers.paused;

/** Whether the sale contract may sell at all: removed from the minters, it can't. */
const mayBuy = (contracts: ContractsState) => contracts.collection.minters.includes(contracts.sale.address);

/** Whether every listing can be collected, at the end of the Sale row; red when none can, as the watch's alert about it. */
export function SalesState({ contracts }: { contracts: ContractsState }) {
  const stopped = allSalesPaused(contracts) ? "All sales paused" : mayBuy(contracts) ? null : "Nobody can buy";
  return <ChainFact attention={stopped ? "serious" : undefined}>{stopped ?? "All sales open"}</ChainFact>;
}

/** The switch for every sale at once — the Sale contract's listings and the offers contract's offers, in one approval:
 * either wallet stops them, only the admin wallet starts them again. The NFT page follows. Nothing shows for a wallet
 * that can't press it. */
export function SalesBlock({ contracts, me, action }: { contracts: ContractsState; me: string | null; action: ChainAction }) {
  const { sale } = contracts;
  const voter = voterOf({ admin: sale.administrator, guardian: sale.guardian }, me);
  const paused = allSalesPaused(contracts);
  const canAct = paused ? voter === "admin" : voter !== null;
  if (!canAct) return null;

  return (
    <AdminButton
      size="sm"
      variant={paused ? "solid" : "warning"}
      disabled={action.busy}
      onClick={() =>
        void action.run({
          question: paused
            ? null
            : {
                heading: "Pause all sales?",
                detail: "Nobody can collect, make an offer or accept one until the admin wallet resumes them.",
                action: "Pause all sales",
              },
          calls: () => pauseAllCalls(!paused),
          afterConfirmed: () => syncAllMintedTokens(!paused),
          done: !paused
            ? "All sales paused. The NFT page shows every listing as Paused."
            : mayBuy(contracts)
              ? "All sales resumed. The NFT page shows them again."
              : "All sales resumed. Nobody can buy until your sale contract is voted in again.",
        })
      }
    >
      {paused ? "Resume all sales" : "Pause all sales"}
    </AdminButton>
  );
}
