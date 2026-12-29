"use client";

import { AdminButton } from "@/components/admin/AdminButton";
import { BulkCheckbox } from "@/components/admin/bulk/BulkCheckbox";
import { WalletName } from "@/components/nft/collect/WalletLink";
import { amountText, type Acceptance, type ChosenOffer } from "@/lib/nft/offer-answers";
import { isExpired } from "@/lib/nft/offers";
import { OfferPicture, untilText } from "./offer-view";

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

/** Accept and Decline, or Return once it has expired. Only its maker can end an offer made on objkt. */
export function OfferButtons({ entry, now, way, busy, paused, onAccept, onDecline, size }: OfferActions & { size: "xs" | "sm" }) {
  const expired = isExpired(entry.offer, now);
  return (
    <div className="flex shrink-0 gap-2">
      {way && !expired ? (
        <AdminButton size={size} variant="solid" disabled={busy || (paused && entry.offer.on === "site")} onClick={onAccept}>
          Accept
        </AdminButton>
      ) : null}
      {entry.offer.on === "site" ? (
        <AdminButton size={size} variant="danger" disabled={busy} onClick={onDecline}>
          {expired ? "Return" : "Decline"}
        </AdminButton>
      ) : null}
    </div>
  );
}

/** What stands in the way of accepting, or that it takes his own copy; null when nothing needs saying. */
export function offerNote({ entry, now, way, paused }: Pick<OfferActions, "entry" | "now" | "way" | "paused">): string | null {
  if (way === undefined || isExpired(entry.offer, now)) return null;
  if (way === null) return "only a holder can accept";
  if (paused && entry.offer.on === "site") return "all sales are paused";
  return way === "own" ? "for your copy" : null;
}

/** One offer: its artwork's picture and name, the amount, its maker and its end. Pressing it opens its pop-up. */
export function OfferRow({ selected, onSelect, onOpen, ...actions }: OfferActions & { selected: boolean; onSelect: () => void; onOpen: () => void }) {
  const { artwork, offer } = actions.entry;
  const amount = amountText(offer.amountMutez, offer.currency);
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
          <span className="block text-sm font-semibold">
            {amount} {offer.on === "objkt" ? <span className="font-normal text-muted-foreground">on objkt</span> : null}
          </span>
          <span className="block text-xs text-muted-foreground">
            <WalletName address={offer.maker} /> · {untilText(offer, actions.now)}
            {note ? ` · ${note}` : ""}
          </span>
        </span>
      </button>
      <OfferButtons {...actions} size="xs" />
    </li>
  );
}
