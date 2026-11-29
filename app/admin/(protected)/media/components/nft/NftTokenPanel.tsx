"use client";

import { AdminButton } from "@/components/admin/AdminButton";
import type { AskConfirm } from "@/components/admin/choice-dialog/ConfirmDialog";
import { WalletBar } from "@/components/admin/nft/WalletBar";
import { useAdminSlice } from "@/hooks/useAdminData";
import { retireCall } from "@/lib/nft/contract-calls";
import { storedMintRecord } from "@/lib/nft/mint-fields";
import { useTokenPanel, type PanelDeps } from "../../lib/mint/useTokenPanel";
import type { MediaItem, NftOnchain } from "../../lib/types";
import { NftCommercialForm } from "./NftCommercialForm";
import { NftHistoryForm } from "./NftHistoryForm";
import { NftListingForm } from "./NftListingForm";
import { NftTokenFacts } from "./NftTokenFacts";

/** A minted artwork in the editor: its token read from the chain, and the actions the contracts allow. */
export function NftTokenPanel({
  item,
  onchain,
  deps,
}: {
  item: MediaItem;
  onchain: NftOnchain;
  deps: Omit<PanelDeps, "mediaId">;
}) {
  const [nft] = useAdminSlice("nft");
  const panel = useTokenPanel({ ...deps, mediaId: item.id });
  const { chain } = panel;
  const showError = (text: string) => deps.setBanner({ type: "err", text });
  const ask: AskConfirm = deps.ask;

  async function retire() {
    const ok = await ask({
      heading: `Retire “${item.title}”?`,
      detail: "It can never be sold or minted, and its metadata can't be registered again.",
      action: "Retire",
    });
    if (ok) await panel.act("collection", [retireCall(onchain.tokenId)], "Retired.");
  }

  return (
    <section className="space-y-4 rounded-3xl border p-5">
      <WalletBar />
      <NftTokenFacts onchain={onchain} mint={storedMintRecord(item.mint)} chain={chain} />
      {panel.readError ? <p className="text-sm text-destructive">{panel.readError}</p> : null}
      {chain ? (
        <>
          <NftListingForm
            tokenId={onchain.tokenId}
            chain={chain}
            panel={panel}
            settings={nft.settings}
            ask={ask}
            confirmIdentity={deps.confirmIdentity}
            showError={showError}
          />
          <NftCommercialForm tokenId={onchain.tokenId} chain={chain} panel={panel} showError={showError} />
          {chain.edition && !chain.edition.retired ? (
            <NftHistoryForm tokenId={onchain.tokenId} records={item.nft?.history ?? []} panel={panel} ask={ask} showError={showError} />
          ) : null}
          {chain.edition && chain.edition.minted === 0 && !chain.edition.retired ? (
            <AdminButton variant="danger" disabled={panel.busy} onClick={() => void retire()}>
              Retire
            </AdminButton>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
