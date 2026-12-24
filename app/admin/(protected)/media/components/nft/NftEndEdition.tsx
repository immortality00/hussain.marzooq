"use client";

import { AdminButton } from "@/components/admin/AdminButton";
import type { AskConfirm } from "@/components/admin/choice-dialog/ConfirmDialog";
import { adminNftHref } from "@/lib/admin-links";
import { readTokenOffers } from "@/lib/client/nft-admin-api";
import { closeCall, retireCall, saleLeftoverCalls } from "@/lib/nft/contract-calls";
import { offersHoldingText } from "@/lib/nft/offers";
import { heldCopies, type ChainEdition, type TokenChainState } from "@/lib/nft/token-state";
import { useTokenOffers } from "../../lib/mint/useTokenOffers";
import type { useTokenPanel } from "../../lib/mint/useTokenPanel";

type Props = {
  mediaId: string;
  title: string;
  tokenId: number;
  chain: TokenChainState;
  edition: ChainEdition;
  panel: ReturnType<typeof useTokenPanel>;
  ask: AskConfirm;
  showError: (text: string) => void;
};

/** What an edition's copies allow: closing it while any is left to sell, retiring it while none has sold. */
export function endsOpen(edition: ChainEdition): { close: boolean; retire: boolean } {
  const open = !edition.retired && !edition.closed;
  return {
    // Sold out, a limited edition has nothing left to end; an open edition can always be ended early.
    close: open && (edition.cap === null || edition.sold < edition.cap),
    retire: edition.sold === 0 && !edition.retired,
  };
}

/**
 * Close edition and Retire, each in one approval with removing what the artwork leaves on the sale contract — never
 * while an offer on it still holds its maker's tez (NFT3i): the offers are answered on the Collections page, and read
 * again from the chain right before the wallet opens.
 */
export function NftEndEdition({ mediaId, title, tokenId, chain, edition, panel, ask, showError }: Props) {
  const offers = useTokenOffers(mediaId);
  const ends = endsOpen(edition);
  // Unread, the buttons wait; the offers the site keeps count until then, and both are read again before the wallet opens.
  const holding = offers.offers?.offers.length ?? chain.offers?.length ?? null;
  const blocked = holding === null ? null : offersHoldingText(holding);

  async function end(call: typeof closeCall, done: string) {
    const fresh = await readTokenOffers(mediaId).catch((error: unknown) => (error instanceof Error ? error.message : "The offers could not be read."));
    if (typeof fresh === "string") return showError(`Not done: ${fresh}`);
    const stillHolding = offersHoldingText(fresh.offers.length);
    if (stillHolding) {
      void offers.reload();
      return showError(`Not done: ${stillHolding}`);
    }
    const leftovers = saleLeftoverCalls(tokenId, chain);
    await panel.act(leftovers.length ? ["collection", "sale"] : "collection", [call(tokenId), ...leftovers], done);
  }

  async function retire() {
    const ok = await ask({
      heading: `Retire “${title}”?`,
      detail: `Its copies are destroyed, it can never be sold, and its metadata can't be registered again.${leftoverSentence(chain)}`,
      action: "Retire",
    });
    if (ok) await end(retireCall, "Retired.");
  }

  async function close() {
    const held = heldCopies(edition);
    const destroyed =
      held === 1
        ? "The copy the collection still holds is destroyed. "
        : held > 1
          ? `The ${held} copies the collection still holds are destroyed. `
          : "";
    const ok = await ask({
      heading: `Close the edition of “${title}”?`,
      detail: `${destroyed}Nothing more can be bought.${leftoverSentence(chain)} This can't be undone.`,
      action: "Close edition",
    });
    if (ok) await end(closeCall, "Edition closed.");
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {ends.close ? (
          <AdminButton variant="danger" disabled={panel.busy || holding !== 0} onClick={() => void close()}>
            Close edition
          </AdminButton>
        ) : null}
        {ends.retire ? (
          <AdminButton variant="danger" disabled={panel.busy || holding !== 0} onClick={() => void retire()}>
            Retire
          </AdminButton>
        ) : null}
        {offers.error ? (
          <AdminButton disabled={panel.busy} onClick={() => void offers.reload()}>
            Try again
          </AdminButton>
        ) : blocked ? (
          <AdminButton href={adminNftHref("offers")}>Offers</AdminButton>
        ) : null}
      </div>
      {offers.error ? <p className="text-xs text-destructive">{offers.error}</p> : blocked ? <p className="text-xs text-muted-foreground">{blocked}</p> : null}
    </div>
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
