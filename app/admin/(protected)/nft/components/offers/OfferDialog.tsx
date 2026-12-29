"use client";

import { useEffect, useState } from "react";
import { AdminButton } from "@/components/admin/AdminButton";
import { WizardSummaryRow } from "@/components/admin/wizard/WizardSummaryRow";
import { HistoryList } from "@/components/nft/collect/HistoryList";
import { WalletLink } from "@/components/nft/collect/WalletLink";
import { ModalPortal } from "@/components/shared/ModalPortal";
import { adminMediaStepHref } from "@/lib/admin-links";
import { readTokenHistory } from "@/lib/client/nft-admin-api";
import { readPatiently } from "@/lib/client/nft-public-api";
import type { HistoryRow } from "@/lib/nft/history";
import { listedOffers } from "@/lib/nft/market-offers";
import { amountText } from "@/lib/nft/offer-answers";
import { isExpired } from "@/lib/nft/offers";
import { localDateTime } from "@/lib/nft/time-left";
import type { OfferedArtwork } from "@/lib/server/nft-offers";
import { editionCount, editionType, listingText, OfferPicture, untilText } from "./offer-view";
import { OfferButtons, offerNote, type OfferActions } from "./OfferRow";

type Props = OfferActions & { closeOnEscape: boolean; onClose: () => void };

const HEADING = "font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground";

/** The artwork's history: as kept, then as the chain holds it. */
function useHistory(artwork: OfferedArtwork): { rows: HistoryRow[]; reading: boolean } {
  const [read, setRead] = useState<HistoryRow[] | null>(null);
  const [reading, setReading] = useState(artwork.mediaId !== null);
  const { mediaId } = artwork;
  useEffect(() => {
    if (!mediaId) return;
    let live = true;
    readPatiently(() => readTokenHistory(mediaId), () => live)
      .then((rows) => live && setRead(rows))
      .catch(() => undefined)
      .finally(() => live && setReading(false));
    return () => {
      live = false;
    };
  }, [mediaId]);
  return { rows: read ?? artwork.history, reading };
}

/**
 * An offer with what's needed to answer it (Hussain, NFT3i Gate 2: "a pop up card should appear when clicked .. with the
 * important details"): the artwork's picture, name, price or that it isn't listed, its edition, the offer, the other
 * offers on it, and its history.
 */
export function OfferDialog({ closeOnEscape, onClose, ...actions }: Props) {
  const { artwork, offer } = actions.entry;
  const history = useHistory(artwork);
  const expired = isExpired(offer, actions.now);
  const share = actions.way === "own" ? offer.share : null;
  const others = listedOffers(artwork.offers, artwork.royalty, artwork.marketOffers).filter((other) => other.key !== offer.key);
  const money = (mutez: number) => amountText(mutez, offer.currency);
  const note = offerNote(actions);

  return (
    <ModalPortal
      onClose={onClose}
      closeOnEscape={closeOnEscape}
      label={`Offer on ${artwork.title}`}
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 sm:items-center sm:p-4"
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-[2rem] border bg-background shadow-2xl sm:rounded-[2rem]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b p-4 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <OfferPicture artwork={artwork} sizes="80px" className="size-20 rounded-2xl sm:hidden" />
            <div className="min-w-0">
              <h2 className="text-lg font-semibold wrap-anywhere">{artwork.title}</h2>
              <p className="text-sm text-muted-foreground">
                {editionType(artwork)} · {editionCount(artwork)}
              </p>
              <p className={artwork.priceMutez === null ? "mt-1 inline-block rounded-full border px-2.5 py-0.5 text-xs text-muted-foreground" : "mt-1 text-sm font-semibold"}>
                {listingText(artwork)}
              </p>
            </div>
          </div>
          <AdminButton data-autofocus size="sm" onClick={onClose}>
            Close
          </AdminButton>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:grid sm:grid-cols-[15rem_minmax(0,1fr)] sm:gap-5 sm:p-5" data-lenis-prevent>
          <OfferPicture artwork={artwork} sizes="240px" className="hidden aspect-[4/5] w-full rounded-2xl sm:block" />
          <div className="space-y-5">
            <section className="space-y-2">
              <h3 className={HEADING}>Offer</h3>
              <dl className="grid gap-2 text-sm">
                <WizardSummaryRow label="Amount" value={money(offer.amountMutez)} />
                {offer.on === "objkt" ? <WizardSummaryRow label="Made on" value="objkt" /> : null}
                <WizardSummaryRow label="From" value={<WalletLink address={offer.maker} />} />
                <WizardSummaryRow label={expired ? "Expired" : "Until"} value={offer.expiry ? localDateTime(offer.expiry) : "No end"} />
                {share ? (
                  <>
                    <WizardSummaryRow label="You receive" value={money(share.restMutez)} />
                    <WizardSummaryRow label="Royalty" value={money(share.royaltyMutez)} />
                    {share.feeMutez ? <WizardSummaryRow label="objkt's fee" value={money(share.feeMutez)} /> : null}
                  </>
                ) : null}
                {note ? <WizardSummaryRow label="Accepting" value={note[0]!.toUpperCase() + note.slice(1)} /> : null}
              </dl>
            </section>
            {others.length ? (
              <section className="space-y-2">
                <h3 className={HEADING}>Other offers on it</h3>
                <ul className="space-y-1.5 text-sm">
                  {others.map((other) => (
                    <li key={other.key} className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <span className="font-medium">{amountText(other.amountMutez, other.currency)}{other.on === "objkt" ? " on objkt" : ""}</span>
                      <span className="text-xs text-muted-foreground">
                        <WalletLink address={other.maker} /> · {untilText(other, actions.now)}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            <section className="space-y-2">
              <h3 className={HEADING}>History</h3>
              {history.rows.length ? (
                <HistoryList rows={history.rows} />
              ) : (
                <p className="text-sm text-muted-foreground">{history.reading ? "Reading the chain…" : "Not read yet."}</p>
              )}
            </section>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t p-4 sm:px-5">
          {artwork.mediaId ? (
            <AdminButton size="sm" href={adminMediaStepHref(artwork.mediaId, "media")}>
              Open the artwork
            </AdminButton>
          ) : (
            <span />
          )}
          <OfferButtons {...actions} size="sm" />
        </div>
      </div>
    </ModalPortal>
  );
}
