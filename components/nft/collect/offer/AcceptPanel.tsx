"use client";

import { useState } from "react";
import { Button } from "@/components/shared/Button";
import type { ListedOffer } from "@/lib/nft/market-offers";
import { localDateTime } from "@/lib/nft/time-left";
import { TezPrice } from "../TezPrice";
import { WalletLink } from "../WalletLink";
import { OnObjkt } from "./OnObjkt";

const WIDE = "w-full justify-center disabled:opacity-60";

type Props = {
  /** Offers the holder can accept now: open, not their own, the one that pays them most first. */
  offers: ListedOffer[];
  commercial: boolean;
  disabled: boolean;
  onAccept: (offer: ListedOffer) => void;
  onCancel: () => void;
};

function Cost({ label, offer, mutez }: { label: string; offer: ListedOffer; mutez: number }) {
  if (mutez <= 0) return null;
  return (
    <div className="flex items-baseline justify-between gap-3 text-muted-foreground">
      <span>{label}</span>
      <TezPrice mutez={mutez} currency={offer.currency} exact />
    </div>
  );
}

/**
 * A holder accepting an offer for their own copy (NFT3i; made on objkt: NFT3k): which offer, what they receive, the
 * royalty and objkt's fee, then one wallet approval — the offers contract, or objkt's marketplace, takes the copy to the
 * offer's maker and pays them in the same operation.
 */
export function AcceptPanel({ offers, commercial, disabled, onAccept, onCancel }: Props) {
  const [chosen, setChosen] = useState(offers[0]?.key ?? null);
  const offer = offers.find((entry) => entry.key === chosen) ?? offers[0];
  if (!offer?.share) return null;
  const { share } = offer;

  return (
    <div className="space-y-3">
      {offers.length > 1 ? (
        <fieldset className="space-y-1.5">
          <legend className="text-sm font-medium">Offers</legend>
          {offers.map((entry) => (
            <label key={entry.key} className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-sm">
              <span className="flex flex-wrap items-center gap-x-2.5">
                <input
                  type="radio"
                  name="offer"
                  className="size-4 accent-foreground"
                  checked={entry.key === offer.key}
                  onChange={() => setChosen(entry.key)}
                />
                <WalletLink address={entry.maker} />
                {entry.on === "objkt" ? <OnObjkt /> : null}
              </span>
              <span className="font-semibold">
                <TezPrice mutez={entry.amountMutez} currency={entry.currency} />
              </span>
            </label>
          ))}
        </fieldset>
      ) : (
        <p className="text-sm text-muted-foreground">
          Offer {offer.on === "objkt" ? "made on objkt by" : "from"} <WalletLink address={offer.maker} />
          {offer.expiry ? `, until ${localDateTime(offer.expiry)}` : ""}
        </p>
      )}
      <div className="space-y-1 text-sm">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-muted-foreground">You receive</span>
          <span className="font-semibold">
            <TezPrice mutez={share.restMutez} currency={offer.currency} exact />
          </span>
        </div>
        <Cost label="Royalty to the artist" offer={offer} mutez={share.royaltyMutez} />
        <Cost label="objkt's fee" offer={offer} mutez={share.feeMutez} />
      </div>
      <p className="text-xs text-muted-foreground">
        {offer.currency === "oXTZ" ? "Paid in oXTZ, objkt's wrapped tez: 1 oXTZ is worth 1 XTZ. " : ""}
        One copy goes to the offer&apos;s maker.{commercial ? " The commercial rights go with it." : ""}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="solid" className={WIDE} disabled={disabled} onClick={() => onAccept(offer)}>
          Accept offer
        </Button>
        <Button className={WIDE} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
