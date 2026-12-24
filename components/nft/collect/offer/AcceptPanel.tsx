"use client";

import { useState } from "react";
import { Button } from "@/components/shared/Button";
import { holderShare, type OpenOffer } from "@/lib/nft/offers";
import { localDateTime } from "@/lib/nft/time-left";
import { TezPrice } from "../TezPrice";
import { WalletLink } from "../WalletLink";

const WIDE = "w-full justify-center disabled:opacity-60";

type Props = {
  /** Offers the holder can accept now: open, not their own, highest first. */
  offers: OpenOffer[];
  /** The artwork's royalty for offers, in basis points. */
  royalty: number;
  commercial: boolean;
  disabled: boolean;
  onAccept: (offer: OpenOffer, restMutez: number) => void;
  onCancel: () => void;
};

/**
 * A holder accepting an offer for their own copy (NFT3i): which offer, what they receive and the royalty, then one
 * wallet approval — the offers contract takes the copy to the offer's maker and pays them in the same operation.
 */
export function AcceptPanel({ offers, royalty, commercial, disabled, onAccept, onCancel }: Props) {
  const [chosen, setChosen] = useState(offers[0]?.id ?? null);
  const offer = offers.find((entry) => entry.id === chosen) ?? offers[0];
  if (!offer) return null;
  const share = holderShare(offer.amountMutez, royalty);

  return (
    <div className="space-y-3">
      {offers.length > 1 ? (
        <fieldset className="space-y-1.5">
          <legend className="text-sm font-medium">Offers</legend>
          {offers.map((entry) => (
            <label key={entry.id} className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-sm">
              <span className="flex items-center gap-2.5">
                <input
                  type="radio"
                  name="offer"
                  className="size-4 accent-foreground"
                  checked={entry.id === offer.id}
                  onChange={() => setChosen(entry.id)}
                />
                <WalletLink address={entry.maker} />
              </span>
              <span className="font-semibold">
                <TezPrice mutez={entry.amountMutez} />
              </span>
            </label>
          ))}
        </fieldset>
      ) : (
        <p className="text-sm text-muted-foreground">
          Offer from <WalletLink address={offer.maker} />, until {localDateTime(offer.expiry)}
        </p>
      )}
      <div className="space-y-1 text-sm">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-muted-foreground">You receive</span>
          <span className="font-semibold">
            <TezPrice mutez={share.restMutez} />
          </span>
        </div>
        {share.royaltyMutez > 0 ? (
          <div className="flex items-baseline justify-between gap-3 text-muted-foreground">
            <span>Royalty to the artist</span>
            <TezPrice mutez={share.royaltyMutez} />
          </div>
        ) : null}
      </div>
      <p className="text-xs text-muted-foreground">One copy goes to the offer&apos;s maker.{commercial ? " The commercial rights go with it." : ""}</p>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="solid" className={WIDE} disabled={disabled} onClick={() => onAccept(offer, share.restMutez)}>
          Accept offer
        </Button>
        <Button className={WIDE} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
