"use client";

import { useCallback, useEffect, useState } from "react";
import type { AdminActionFeedbackState } from "@/components/admin/action-feedback/AdminActionFeedback";
import { AdminButton } from "@/components/admin/AdminButton";
import type { AskConfirm } from "@/components/admin/choice-dialog/ConfirmDialog";
import { WalletBar } from "@/components/admin/nft/WalletBar";
import { useTezosWallet } from "@/hooks/useTezosWallet";
import { readContracts } from "@/lib/client/nft-admin-api";
import { TZKT_CREDIT } from "@/lib/nft/tezos-contracts";
import type { ContractsState } from "@/lib/server/nft-contracts-state";
import { ROLE_TITLE } from "../lib/change-lines";
import { roleViews } from "../lib/wallet-changes";
import { ChainAddress } from "./ChainRow";
import { MintersRow } from "./MintersRow";
import { RoleRow } from "./RoleRow";
import { SalesRow } from "./SalesRow";
import { useChainAction } from "./useChainAction";

const readError = (failure: unknown) => (failure instanceof Error ? failure.message : "The chain could not be read.");

/** Who controls the three contracts as the chain holds it now, the changes under way, and the steps the connected wallet can take. */
export function ContractsPanel({ setFeedback, ask }: { setFeedback: (feedback: AdminActionFeedbackState) => void; ask: AskConfirm }) {
  const [contracts, setContracts] = useState<ContractsState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const wallet = useTezosWallet();

  const reload = useCallback(async () => {
    try {
      setContracts(await readContracts());
      setError(null);
    } catch (failure) {
      setError(readError(failure));
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    readContracts().then(
      (state) => {
        if (!cancelled) setContracts(state);
      },
      (failure: unknown) => {
        if (!cancelled) setError(readError(failure));
      }
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const action = useChainAction({ reload, setFeedback, ask, shownFor: wallet.address });
  // The steps are worked out for the moment the chain was read; Refresh reads it again.
  const now = contracts ? Date.parse(contracts.readAt) : 0;
  const views = contracts ? roleViews(contracts, now) : [];
  const roleOf = (address: string) => {
    const held = views.filter((view) => view.holder === address).map((view) => ROLE_TITLE[view.role]);
    return held.length ? held.join(" · ") : "Not a wallet of this collection";
  };

  return (
    <section className="space-y-4 rounded-3xl border p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium">Wallets and contracts</p>
        <AdminButton size="sm" disabled={action.busy} onClick={() => void reload()}>
          Refresh
        </AdminButton>
      </div>
      <WalletBar roleOf={contracts ? roleOf : undefined} />
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {contracts ? (
        <>
          <div className="divide-y rounded-2xl border">
            {views.map((view) => (
              <RoleRow key={view.role} view={view} me={wallet.address} now={now} action={action} />
            ))}
            <MintersRow contracts={contracts} me={wallet.address} now={now} action={action} />
            <SalesRow contracts={contracts} me={wallet.address} action={action} />
          </div>
          <div className="space-y-1.5">
            <ChainAddress value={contracts.collection.address} label={`Collection · ${contracts.collection.nextTokenId} artworks registered`} />
            <ChainAddress value={contracts.sale.address} label="Sale" />
            <ChainAddress value={contracts.payout.address} label="Payout" />
            <a href={TZKT_CREDIT.href} target="_blank" rel="noopener noreferrer" className="block text-xs text-muted-foreground underline underline-offset-4">
              {TZKT_CREDIT.text}
            </a>
          </div>
        </>
      ) : null}
    </section>
  );
}
