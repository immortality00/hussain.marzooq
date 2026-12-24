"use client";

import { AdminButton } from "@/components/admin/AdminButton";
import { BulkCheckbox } from "@/components/admin/bulk/BulkCheckbox";
import { WalletName } from "@/components/nft/collect/WalletLink";
import { mutezToTez } from "@/lib/nft/mint-fields";
import type { Acceptance, ChosenOffer } from "@/lib/nft/offer-answers";
import { isExpired } from "@/lib/nft/offers";
import { localDateTime } from "@/lib/nft/time-left";
import { OfferPicture } from "./offer-view";

export type OfferActions = {
  entry: ChosenOffer;
  now: Date;
  /** Which copy accepting takes; null when it can't be accepted from here, undefined until the contracts are known. */
  way: Acceptance["way"] | null | undefined;
  busy: boolean;
  paused: boolean;
  onAccept: () => void;
  onDecline: () => void;
};

/** Accept and Decline, or Return once it has expired. */
export function OfferButtons({ entry, now, way, busy, paused, onAccept, onDecline, size }: OfferActions & { size: "xs" | "sm" }) {
  const expired = isExpired(entry.offer, now);
  return (
    <div className="flex shrink-0 gap-2">
      {way && !expired ? (
        <AdminButton size={size} variant="solid" disabled={busy || paused} onClick={onAccept}>
          Accept
        </AdminButton>
      ) : null}
      <AdminButton size={size} variant="danger" disabled={busy} onClick={onDecline}>
        {expired ? "Return" : "Decline"}
      </AdminButton>
    </div>
  );
}

/** What stands in the way of accepting, or that it takes his own copy; null when nothing needs saying. */
export function offerNote({ entry, now, way, paused }: Pick<OfferActions, "entry" | "now" | "way" | "paused">): string | null {
  if (way === undefined || isExpired(entry.offer, now)) return null;
  if (way === null) return "only a holder can accept";
  if (paused) return "all sales are paused";
  return way === "own" ? "for your copy" : null;
}

/** One offer: its artwork's picture and name, the amount, its maker and its end. Pressing it opens its pop-up. */
export function OfferRow({ selected, onSelect, onOpen, ...actions }: OfferActions & { selected: boolean; onSelect: () => void; onOpen: () => void }) {
  const { artwork, offer } = actions.entry;
  const amount = `${mutezToTez(offer.amountMutez)} tez`;
  const note = offerNote(actions);
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-2.5">
      <BulkCheckbox checked={selected} onChange={onSelect} label={`Select the ${amount} offer on ${artwork.title}`} />
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Open the ${amount} offer on ${artwork.title}`}
        className="-my-1 flex min-w-0 flex-1 basis-56 items-center gap-3 rounded-xl py-1 text-left outline-none hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring"
      >
        <OfferPicture artwork={artwork} sizes="56px" className="size-14 rounded-xl" />
        <span className="min-w-0">
          <span className="block text-sm font-medium wrap-anywhere">{artwork.title}</span>
          <span className="block text-sm font-semibold">{amount}</span>
          <span className="block text-xs text-muted-foreground">
            <WalletName address={offer.maker} /> · {isExpired(offer, actions.now) ? "expired" : "until"} {localDateTime(offer.expiry)}
            {note ? ` · ${note}` : ""}
          </span>
        </span>
      </button>
      <OfferButtons {...actions} size="xs" />
    </li>
  );
}
