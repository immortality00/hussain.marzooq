"use client";

import { useMemo } from "react";
import { WalletBar } from "@/components/admin/nft/WalletBar";
import { useAdminSlice } from "@/hooks/useAdminData";
import { storedMintRecord } from "@/lib/nft/mint-fields";
import { storedChainState } from "@/lib/nft/token-state";
import { useTokenPanel, type PanelDeps } from "../../lib/mint/useTokenPanel";
import type { MediaItem, NftOnchain } from "../../lib/types";
import { NftCommercialForm } from "./NftCommercialForm";
import { endsOpen, NftEndEdition } from "./NftEndEdition";
import { NftHistoryForm } from "./NftHistoryForm";
import { NftListingForm } from "./NftListingForm";
import { NftTokenFacts } from "./NftTokenFacts";

/** A minted artwork in the editor: its token as the site last read it at once, then as the chain holds it, and the
 * actions the contracts allow (a form starts again when the chain says something else than was kept). Offers on it are
 * answered on the Collections page, with every other artwork's (OffersSection). */
export function NftTokenPanel({
  item,
  onchain,
  deps,
}: {
  item: MediaItem;
  onchain: NftOnchain;
  deps: Omit<PanelDeps, "mediaId" | "kept">;
}) {
  const [nft] = useAdminSlice("nft");
  const kept = useMemo(() => storedChainState(onchain.tokenId, item.nft?.chain?.facts, item.nft?.chain?.readAt), [onchain.tokenId, item.nft?.chain]);
  const panel = useTokenPanel({ ...deps, mediaId: item.id, kept });
  const { chain } = panel;
  const mint = storedMintRecord(item.mint);
  const showError = (text: string) => deps.setBanner({ type: "err", text });
  const ask = deps.ask;
  const edition = chain?.edition ?? null;
  const ends = edition ? endsOpen(edition) : null;

  return (
    <section className="space-y-4 rounded-3xl border p-5">
      <WalletBar />
      <NftTokenFacts onchain={onchain} mint={mint} chain={chain} />
      {panel.readError ? <p className="text-sm text-destructive">{panel.readError}</p> : null}
      {chain ? (
        <>
          <NftListingForm
            key={`sale ${JSON.stringify(chain.sale)}`}
            tokenId={onchain.tokenId}
            chain={chain}
            panel={panel}
            settings={nft.settings}
            ask={ask}
            confirmIdentity={deps.confirmIdentity}
            showError={showError}
          />
          <NftCommercialForm key={`rights ${chain.commercialPriceMutez}`} tokenId={onchain.tokenId} chain={chain} panel={panel} showError={showError} />
          {edition && !edition.retired ? (
            <NftHistoryForm tokenId={onchain.tokenId} records={item.nft?.history ?? []} panel={panel} ask={ask} showError={showError} />
          ) : null}
          {edition && (ends?.close || ends?.retire) ? (
            <NftEndEdition
              mediaId={item.id}
              title={item.title}
              tokenId={onchain.tokenId}
              chain={chain}
              edition={edition}
              panel={panel}
              ask={ask}
              showError={showError}
            />
          ) : null}
        </>
      ) : null}
    </section>
  );
}
