"use client";

import { useState, type ReactNode } from "react";
import type { AdminActionFeedbackState } from "@/components/admin/action-feedback/AdminActionFeedback";
import { AdminButton } from "@/components/admin/AdminButton";
import { AdminCard } from "@/components/admin/AdminCard";
import type { AskConfirm } from "@/components/admin/choice-dialog/ConfirmDialog";
import { AlertPlaceProvider, targetedProps } from "@/components/admin/alerts/place";
import { WalletBar } from "@/components/admin/nft/WalletBar";
import { useNow } from "@/hooks/useNow";
import { useRevealFocus } from "@/hooks/useRevealFocus";
import { useTezosWallet } from "@/hooks/useTezosWallet";
import { FOCUS_ATTRIBUTE } from "@/lib/client/list-return";
import { ROLE_TITLE } from "../lib/change-lines";
import { sectionOf } from "../lib/open-changes";
import { roleViews } from "../lib/wallet-changes";
import { CollectionSettingsForm } from "./CollectionSettingsForm";
import { ContractsSection } from "./ContractsSection";
import { OffersSection } from "./offers/OffersSection";
import { RoleRow } from "./RoleRow";
import { UnfinishedMints } from "./UnfinishedMints";
import { WalletCopies } from "./WalletCopies";
import { useChainAction } from "./useChainAction";
import { useChainRead } from "./useChainRead";

type Props = {
  /** The blockchain tabs, which share the first row with this chain's wallet. */
  tabs: ReactNode;
  /** The section or row an alert opened (`?focus=`), outlined while the address points at it. */
  focus: string;
  setFeedback: (feedback: AdminActionFeedbackState) => void;
  ask: AskConfirm;
};

/** Tezos's tab: the connected wallet beside the chain tabs, then the offers to answer, the collection's wallets, the copies the connected
 * wallet holds, its contracts, its settings and its unfinished mints. A row or card an unread alert is about carries its badge (the menu's count, followed down
 * to its place); one an alert's link opened is outlined. */
export function TezosChain({ tabs, focus, setFeedback, ask }: Props) {
  const { chain, live, error, reading, reload } = useChainRead();
  const clock = useNow();
  const wallet = useTezosWallet();
  const [answered, setAnswered] = useState(0);
  useRevealFocus(focus, Boolean(chain || error), sectionOf);

  const action = useChainAction({ reload, setFeedback, ask, shownFor: wallet.address });
  const contracts = chain?.contracts ?? null;
  // The steps are worked out for the moment the chain was read (Refresh reads it again), and only from the chain's own
  // answer: what the site keeps shows who holds what until it arrives.
  const now = !contracts ? 0 : live ? Date.parse(contracts.readAt) : (clock ?? Date.parse(contracts.readAt));
  const signer = live ? wallet.address : null;
  const views = contracts ? roleViews(contracts, now) : [];
  const roleOf = (address: string) => {
    const held = views.filter((view) => view.holder === address).map((view) => ROLE_TITLE[view.role]);
    return held.length ? held.join(" · ") : "Not a wallet of this collection";
  };
  const status = (
    <p className={`px-5 py-3 text-sm ${error ? "text-destructive" : "text-muted-foreground"}`}>{error ?? "Reading the chain…"}</p>
  );

  return (
    <AlertPlaceProvider page="/admin/nft" focus={focus}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {tabs}
          <div {...{ [FOCUS_ATTRIBUTE]: "wallet" }} {...targetedProps(focus === "wallet")} className="-m-1.5 rounded-xl p-1.5">
            <WalletBar inline roleOf={contracts ? roleOf : undefined} />
          </div>
        </div>
        <OffersSection contracts={contracts} me={wallet.address} action={action} ask={ask} setFeedback={setFeedback} onAnswered={() => setAnswered((count) => count + 1)} />
        <AdminCard
          title="Wallets"
          focusId="wallets"
          action={
            <AdminButton size="xs" disabled={action.busy || reading} onClick={() => void reload()}>
              {reading ? "Updating…" : "Refresh"}
            </AdminButton>
          }
        >
          {chain ? (
            <div className="divide-y">
              {views.map((view) => (
                <RoleRow key={view.role} view={view} me={signer} now={now} action={action} balance={chain.balances[view.holder]} />
              ))}
              {error ? status : null}
            </div>
          ) : (
            status
          )}
        </AdminCard>
        <WalletCopies key={`${wallet.address ?? "none"}:${answered}`} me={wallet.address} action={action} setFeedback={setFeedback} />
        <ContractsSection contracts={contracts} me={signer} now={now} action={action} status={status} />
        <CollectionSettingsForm setFeedback={setFeedback} />
        <UnfinishedMints setFeedback={setFeedback} ask={ask} />
      </div>
    </AlertPlaceProvider>
  );
}
