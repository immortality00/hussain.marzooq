"use client";

import { useId, useState } from "react";
import { AdminButton } from "@/components/admin/AdminButton";
import { PriceInput } from "@/components/admin/nft/PriceInput";
import { commercialPriceCall, removeCommercialPriceCall } from "@/lib/nft/contract-calls";
import { mutezToTez, tezToMutez } from "@/lib/nft/mint-fields";
import type { TokenChainState } from "@/lib/nft/token-state";
import type { useTokenPanel } from "../../lib/mint/useTokenPanel";

/** The commercial rights' price on a 1/1 that offers them, until they are sold. */
export function NftCommercialForm({
  tokenId,
  chain,
  panel,
  showError,
}: {
  tokenId: number;
  chain: TokenChainState;
  panel: ReturnType<typeof useTokenPanel>;
  showError: (text: string) => void;
}) {
  const priceId = useId();
  const edition = chain.edition;
  const [price, setPrice] = useState(chain.commercialPriceMutez !== null ? mutezToTez(chain.commercialPriceMutez) : "");
  if (!edition || edition.commercial || edition.commercialFloorMutez === null) return null;
  const floor = edition.commercialFloorMutez;
  const removePrice = () => void panel.act("sale", [removeCommercialPriceCall(tokenId)], "Commercial price removed.");
  // Closed or retired, no copy can be bought or held: a price left on the sale contract can only be removed.
  if (edition.closed || edition.retired) {
    return chain.commercialPriceMutez !== null ? (
      <AdminButton variant="danger" disabled={panel.busy} onClick={removePrice}>
        Remove commercial price
      </AdminButton>
    ) : null;
  }

  function set() {
    const mutez = tezToMutez(price);
    if (mutez === null) return showError("Commercial price: use a number in tez, up to six decimals.");
    if (mutez < floor) return showError(`Commercial price not allowed: below the commercial rights minimum of ${mutezToTez(floor)} tez.`);
    void panel.act("sale", [commercialPriceCall(tokenId, mutez)], `Commercial rights priced at ${mutezToTez(mutez)} tez.`);
  }

  return (
    <div className="space-y-3 rounded-2xl border p-4">
      <div className="space-y-1 md:max-w-xs">
        <label htmlFor={priceId} className="block text-sm font-medium">
          Commercial price (tez)
        </label>
        <PriceInput id={priceId} value={price} onChange={setPrice} limits={{ lowestMutez: floor, lowestName: "commercial rights minimum" }} />
      </div>
      <div className="flex flex-wrap gap-2">
        <AdminButton variant="solid" disabled={panel.busy} onClick={set}>
          Set price
        </AdminButton>
        {chain.commercialPriceMutez !== null ? (
          <AdminButton disabled={panel.busy} onClick={removePrice}>
            Remove price
          </AdminButton>
        ) : null}
      </div>
    </div>
  );
}
