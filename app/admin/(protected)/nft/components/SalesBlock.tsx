"use client";

import { AdminButton } from "@/components/admin/AdminButton";
import { syncAllMintedTokens } from "@/lib/client/nft-admin-api";
import { pauseAllCall } from "@/lib/nft/contract-calls";
import type { ContractsState } from "@/lib/server/nft-contracts-state";
import { voterOf } from "../lib/wallet-changes";
import { ChainFact } from "./ChainRow";
import type { ChainAction } from "./useChainAction";

/** Whether every listing can be collected, at the end of the Sale row; paused is red, as the watch's alert about it. */
export function SalesState({ paused }: { paused: boolean }) {
  return <ChainFact attention={paused ? "serious" : undefined}>{paused ? "All sales paused" : "All sales open"}</ChainFact>;
}

/** The Sale contract's switch for every listing at once: either wallet stops them, only the admin wallet starts them
 * again. The NFT page follows. Nothing shows for a wallet that can't press it. */
export function SalesBlock({ contracts, me, action }: { contracts: ContractsState; me: string | null; action: ChainAction }) {
  const { sale } = contracts;
  const voter = voterOf({ admin: sale.administrator, guardian: sale.guardian }, me);
  const paused = sale.paused;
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
            : { heading: "Pause all sales?", detail: "Nobody can collect until the admin wallet resumes them.", action: "Pause all sales" },
          calls: () => [pauseAllCall(!paused)],
          afterConfirmed: () => syncAllMintedTokens(!paused),
          done: paused ? "All sales resumed. The NFT page shows them again." : "All sales paused. The NFT page shows every listing as Paused.",
        })
      }
    >
      {paused ? "Resume all sales" : "Pause all sales"}
    </AdminButton>
  );
}
