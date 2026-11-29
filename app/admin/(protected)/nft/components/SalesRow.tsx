"use client";

import { AdminButton } from "@/components/admin/AdminButton";
import { syncAllMintedTokens } from "@/lib/client/nft-admin-api";
import { pauseAllCall } from "@/lib/nft/contract-calls";
import type { ContractsState } from "@/lib/server/nft-contracts-state";
import { voterOf } from "../lib/wallet-changes";
import { ChainRow } from "./ChainRow";
import type { ChainAction } from "./useChainAction";

/** Every listing at once: either wallet stops them, only the admin wallet starts them again. The NFT page follows. */
export function SalesRow({ contracts, me, action }: { contracts: ContractsState; me: string | null; action: ChainAction }) {
  const { sale } = contracts;
  const voter = voterOf({ admin: sale.administrator, guardian: sale.guardian }, me);
  const paused = sale.paused;
  const canAct = paused ? voter === "admin" : voter !== null;

  return (
    <ChainRow title="All sales">
      <p className="text-sm">{paused ? "Paused" : "Open"}</p>
      {canAct ? (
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
      ) : null}
    </ChainRow>
  );
}
