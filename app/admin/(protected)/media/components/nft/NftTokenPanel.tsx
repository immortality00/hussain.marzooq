"use client";

import { AdminButton } from "@/components/admin/AdminButton";
import type { AskConfirm } from "@/components/admin/choice-dialog/ConfirmDialog";
import { WalletBar } from "@/components/admin/nft/WalletBar";
import { useAdminSlice } from "@/hooks/useAdminData";
import { closeCall, retireCall, saleLeftoverCalls } from "@/lib/nft/contract-calls";
import { storedMintRecord } from "@/lib/nft/mint-fields";
import { heldCopies, type TokenChainState } from "@/lib/nft/token-state";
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

  /** Retiring or closing in one approval with removing what it leaves on the sale contract. */
  async function end(state: TokenChainState, call: typeof closeCall, done: string) {
    const leftovers = saleLeftoverCalls(onchain.tokenId, state);
    await panel.act(leftovers.length ? ["collection", "sale"] : "collection", [call(onchain.tokenId), ...leftovers], done);
  }

  async function retire(state: TokenChainState) {
    const ok = await ask({
      heading: `Retire “${item.title}”?`,
      detail: `Its copies are destroyed, it can never be sold, and its metadata can't be registered again.${leftoverSentence(state)}`,
      action: "Retire",
    });
    if (ok) await end(state, retireCall, "Retired.");
  }

  async function close(state: TokenChainState, held: number) {
    const destroyed =
      held === 1
        ? "The copy the collection still holds is destroyed. "
        : held > 1
          ? `The ${held} copies the collection still holds are destroyed. `
          : "";
    const ok = await ask({
      heading: `Close the edition of “${item.title}”?`,
      detail: `${destroyed}Nothing more can be bought.${leftoverSentence(state)} This can't be undone.`,
      action: "Close edition",
    });
    if (ok) await end(state, closeCall, "Edition closed.");
  }

  const edition = chain?.edition ?? null;
  const open = Boolean(edition && !edition.retired && !edition.closed);
  // Sold out, a limited edition has nothing left to end; an open edition can always be ended early.
  const canClose = Boolean(open && edition && (edition.cap === null || edition.sold < edition.cap));
  const canRetire = Boolean(edition && edition.sold === 0 && !edition.retired);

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
          {canClose || canRetire ? (
            <div className="flex flex-wrap gap-2">
              {canClose && edition ? (
                <AdminButton variant="danger" disabled={panel.busy} onClick={() => void close(chain, heldCopies(edition))}>
                  Close edition
                </AdminButton>
              ) : null}
              {canRetire ? (
                <AdminButton variant="danger" disabled={panel.busy} onClick={() => void retire(chain)}>
                  Retire
                </AdminButton>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

/** What else the approval removes, said in the question. */
function leftoverSentence(state: TokenChainState): string {
  const listed = Boolean(state.sale);
  const priced = state.commercialPriceMutez !== null;
  if (listed && priced) return " Its listing and commercial rights price are removed too.";
  if (listed) return " Its listing is removed too.";
  return priced ? " Its commercial rights price is removed too." : "";
}
