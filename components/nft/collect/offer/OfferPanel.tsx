"use client";

import { useId, useState } from "react";
import { Button } from "@/components/shared/Button";
import { chipClasses } from "@/components/shared/chip-classes";
import { FormStatus } from "@/components/shared/FormStatus";
import { tezToMutez } from "@/lib/nft/mint-fields";
import { DEFAULT_OFFER_DAYS, OFFER_DAYS, offerAmountRefusal, type OfferDays } from "@/lib/nft/offers";
import { TezPrice } from "../TezPrice";

const WIDE = "w-full justify-center disabled:opacity-60";
const FIELD =
  "w-full rounded-xl border bg-background px-3 py-2 text-base outline-none focus:ring-2 focus:ring-ring md:text-sm";

/** What has been typed: held by the panel's parent, so it is still there after a cancel in the wallet or a refusal. */
export type OfferDraft = { amount: string; days: OfferDays };
export const EMPTY_OFFER: OfferDraft = { amount: "", days: DEFAULT_OFFER_DAYS };

type Props = {
  draft: OfferDraft;
  onDraft: (draft: OfferDraft) => void;
  /** The artwork's floor: the contract refuses an offer under it. */
  floorMutez: number;
  disabled: boolean;
  onOffer: (amountMutez: number, days: OfferDays) => void;
  /** Back to the window's other actions; the pop-up has none to go back to, only its Close. */
  onCancel?: () => void;
};

/**
 * Making an offer on an artwork, listed or not (NFT3i): an amount in tez, how long it stands, then one wallet
 * approval sending the tez to the offers contract, where it waits until the offer ends.
 */
export function OfferPanel({ draft, onDraft, floorMutez, disabled, onOffer, onCancel }: Props) {
  const inputId = useId();
  const daysId = useId();
  const { amount, days } = draft;
  const [refusal, setRefusal] = useState<string | null>(null);
  const mutez = tezToMutez(amount);

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        const why = offerAmountRefusal(mutez, floorMutez);
        if (why || mutez === null) return setRefusal(why);
        onOffer(mutez, days);
      }}
    >
      <label htmlFor={inputId} className="block text-sm font-medium">
        Your offer, in tez
      </label>
      <input
        id={inputId}
        value={amount}
        onChange={(event) => {
          onDraft({ ...draft, amount: event.target.value });
          setRefusal(null);
        }}
        inputMode="decimal"
        placeholder="0.00"
        autoComplete="off"
        maxLength={20}
        autoFocus
        data-autofocus
        aria-invalid={refusal ? true : undefined}
        className={FIELD}
      />
      <div role="group" aria-labelledby={daysId} className="flex flex-wrap items-center gap-1.5">
        <span id={daysId} className="mr-1 text-sm font-medium">
          For
        </span>
        {OFFER_DAYS.map((length) => (
          <button key={length} type="button" aria-pressed={days === length} className={chipClasses(days === length, "px-3")} onClick={() => onDraft({ ...draft, days: length })}>
            {length === 1 ? "1 day" : `${length} days`}
          </button>
        ))}
      </div>
      {/* The refusal takes the note's place, so the buttons under it never move. */}
      {refusal ? (
        <FormStatus status={{ type: "err", text: refusal }} />
      ) : (
        <p className="text-xs text-muted-foreground">
          Your tez waits on the offers contract until the offer is accepted or declined. You can withdraw it at any time, and take it
          back once it expires.
        </p>
      )}
      <div className={onCancel ? "grid grid-cols-2 gap-2" : undefined}>
        <Button type="submit" variant="solid" className={WIDE} disabled={disabled || mutez === null}>
          {mutez !== null && mutez > 0 ? (
            <span>
              Offer <TezPrice mutez={mutez} />
            </span>
          ) : (
            "Make offer"
          )}
        </Button>
        {onCancel ? (
          <Button className={WIDE} onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}
