"use client";

import { useId, useState } from "react";
import { AdminButton } from "@/components/admin/AdminButton";
import { adminInputClasses } from "@/components/admin/admin-input";
import { PriceInput } from "@/components/admin/nft/PriceInput";
import type { CollectionSettings } from "@/lib/nft/collection-settings";
import { pauseSaleCall, removeSaleCall, setSaleCall } from "@/lib/nft/contract-calls";
import { FREE_MUTEZ, mutezToTez, tezToMutez } from "@/lib/nft/mint-fields";
import { listingFor } from "@/lib/nft/registration";
import type { TokenChainState } from "@/lib/nft/token-state";
import type { useTokenPanel } from "../../lib/mint/useTokenPanel";
import { confirmBelowMinimum } from "../../lib/mint/wallet-checks";
import type { AskConfirm } from "@/components/admin/choice-dialog/ConfirmDialog";

type Panel = ReturnType<typeof useTokenPanel>;

const START_LEEWAY_MS = 60_000;

/** An ISO time as a datetime-local value in the browser's time zone. */
const localInput = (iso: string) => {
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

/** List, change the price or end, pause, resume or remove the listing: each one wallet approval. */
export function NftListingForm({
  tokenId,
  chain,
  panel,
  settings,
  ask,
  confirmIdentity,
  showError,
}: {
  tokenId: number;
  chain: TokenChainState;
  panel: Panel;
  settings: CollectionSettings;
  ask: AskConfirm;
  confirmIdentity: () => Promise<boolean>;
  showError: (text: string) => void;
}) {
  const priceId = useId();
  const sale = chain.sale;
  const edition = chain.edition;
  const [price, setPrice] = useState(sale ? mutezToTez(sale.priceMutez) : "");
  const [perWallet, setPerWallet] = useState(String(sale?.maxPerWallet ?? 1));
  const [end, setEnd] = useState(sale?.end ? localInput(sale.end) : "");
  if (!edition) return null;
  // A closed or retired edition sells nothing more: a listing left on the sale contract can only be removed.
  if (edition.closed || edition.retired) {
    return sale ? (
      <AdminButton variant="danger" disabled={panel.busy} onClick={() => void panel.act("sale", [removeSaleCall(tokenId)], "Listing removed.")}>
        Remove listing
      </AdminButton>
    ) : null;
  }
  const single = edition.cap === 1;
  const free = edition.floorMutez === FREE_MUTEZ;

  async function list() {
    const listing = listingFor(
      {
        priceMutez: tezToMutez(price),
        start: sale ? new Date(sale.start) : new Date(Date.now() - START_LEEWAY_MS),
        end: end ? new Date(end) : null,
        maxPerWallet: Number(perWallet),
      },
      { floorMutez: edition!.floorMutez, singleCopy: single }
    );
    if (!listing.ok) return showError(listing.error);
    const minimum = settings.minimumPriceMutez;
    if (!free && minimum !== null && listing.value.priceMutez < minimum) {
      if (!(await confirmBelowMinimum(ask, confirmIdentity, listing.value.priceMutez, minimum).catch(() => false))) return;
    }
    await panel.act("sale", [setSaleCall(tokenId, listing.value)], sale ? "Listing updated." : `Listed at ${mutezToTez(listing.value.priceMutez)} tez.`);
  }

  return (
    <div className="space-y-3 rounded-2xl border p-4">
      <div className="grid gap-3 md:grid-cols-3">
        <div className="space-y-1">
          <label htmlFor={priceId} className="block text-sm font-medium">
            Price (tez)
          </label>
          <PriceInput
            id={priceId}
            value={price}
            onChange={setPrice}
            limits={{ lowestMutez: edition.floorMutez, lowestName: "absolute minimum", minimumMutez: free ? null : settings.minimumPriceMutez }}
          />
        </div>
        {!single ? (
          <label className="space-y-1">
            <span className="text-sm font-medium">Copies per wallet</span>
            <input value={perWallet} onChange={(e) => setPerWallet(e.target.value.replace(/[^\d]/g, ""))} inputMode="numeric" className={adminInputClasses()} />
          </label>
        ) : null}
        <label className="space-y-1">
          <span className="text-sm font-medium">Sale ends</span>
          <input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} className={adminInputClasses()} />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <AdminButton variant="solid" disabled={panel.busy} onClick={() => void list()}>
          {sale ? "Update listing" : "List"}
        </AdminButton>
        {sale ? (
          <>
            <AdminButton disabled={panel.busy} onClick={() => void panel.act("sale", [pauseSaleCall(tokenId, !sale.paused)], sale.paused ? "Listing resumed." : "Listing paused.")}>
              {sale.paused ? "Resume" : "Pause"}
            </AdminButton>
            <AdminButton variant="danger" disabled={panel.busy} onClick={() => void panel.act("sale", [removeSaleCall(tokenId)], "Listing removed.")}>
              Remove listing
            </AdminButton>
          </>
        ) : null}
      </div>
    </div>
  );
}
