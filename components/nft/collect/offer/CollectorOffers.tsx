"use client";

import { useState } from "react";
import Link from "next/link";
import { HandCoins } from "lucide-react";
import { Button } from "@/components/shared/Button";
import { chipClasses } from "@/components/shared/chip-classes";
import { RollingNumber } from "@/components/shared/RollingNumber";
import { useNow } from "@/hooks/useNow";
import { collectorOffers, type OfferOn } from "@/lib/nft/collector-offers";
import { isExpired } from "@/lib/nft/offers";
import { localDateTime } from "@/lib/nft/time-left";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import { CollectSheet } from "../CollectSheet";
import { useCollect, type Collect } from "../CollectProvider";
import { LineThumb } from "../LineThumb";
import { MoveResult } from "../move/MoveResult";
import { TezPrice } from "../TezPrice";
import { WalletLink } from "../WalletLink";
import { AcceptPanel } from "./AcceptPanel";
import { OnObjkt } from "./OnObjkt";

/**
 * Offers, at the end of the NFT page's search bar beside the cart: shown while the connected wallet has offers out, or
 * offers on artworks it holds, with how many. Opens them all in one place, to take back or accept.
 */
export function CollectorOffersButton({ items }: { items: PublicNftItem[] }) {
  const collect = useCollect();
  const now = useNow();
  const [open, setOpen] = useState(false);
  if (!collect || now === null) return null;
  const offers = collectorOffers(items, collect.collector.address, collect.collector.owned, new Date(now));
  const count = offers.made.length + offers.received.length;
  return (
    <>
      {count ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={`Offers, ${count}`}
          className={chipClasses(false, "shrink-0 gap-2 text-foreground")}
        >
          <HandCoins aria-hidden className="h-4 w-4" />
          <span className="hidden sm:inline">Offers</span>
          <span aria-hidden className="hidden text-muted-foreground sm:inline">
            ·
          </span>
          <RollingNumber value={count} />
        </button>
      ) : null}
      {open ? <OffersSheet collect={collect} offers={offers} now={new Date(now)} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function OfferLine({ on, now, children }: { on: OfferOn; now: Date; children: React.ReactNode }) {
  const { item, offer } = on;
  return (
    <li className="flex items-center gap-3 border-t py-3 first:border-t-0">
      <LineThumb item={item} />
      <div className="min-w-0 flex-1">
        <Link href={item.href} className="block text-sm font-semibold wrap-anywhere hover:underline hover:underline-offset-4">
          {item.title || "An artwork"}
        </Link>
        <p className="text-sm">
          <TezPrice mutez={offer.amountMutez} currency={offer.currency} /> {offer.on === "objkt" ? <OnObjkt /> : null}
        </p>
        <p className="text-xs text-muted-foreground">
          {offer.expiry ? `${isExpired(offer, now) ? "Expired" : "Until"} ${localDateTime(offer.expiry)}` : "No end"}
        </p>
      </div>
      {children}
    </li>
  );
}

const HEADING = "pt-4 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground";

/** The wallet's own offers, each with Withdraw or Get your tez back, and the offers on artworks it holds, each with
 * Accept: one wallet approval at a time, its steps and how it went in the footer. */
function OffersSheet({ collect, offers, now, onClose }: { collect: Collect; offers: ReturnType<typeof collectorOffers>; now: Date; onClose: () => void }) {
  const { moves, busy, collector } = collect;
  const [acceptingKey, setAcceptingKey] = useState<string | null>(null);
  const accepting = offers.received.find((on) => on.offer.key === acceptingKey) ?? null;
  const current = moves.current && moves.current.phase.kind !== "idle" ? { id: moves.current.id, phase: moves.current.phase } : null;
  const close = () => {
    if (current && current.phase.kind !== "busy") moves.reset(current.id);
    onClose();
  };

  const takeBack = ({ item, offer }: OfferOn) =>
    void moves.start(item, isExpired(offer, now) ? { kind: "return", offerIds: [offer.id] } : { kind: "withdraw", offerId: offer.id }, offer.maker);

  let footer: React.ReactNode = null;
  if (current) {
    footer = (
      <MoveResult
        phase={current.phase}
        onAgain={() => moves.reset(current.id)}
        onDone={() => {
          moves.reset(current.id);
          setAcceptingKey(null);
        }}
      />
    );
  } else if (accepting && collector.address) {
    const { item, offer } = accepting;
    const holder = collector.address;
    footer = (
      <AcceptPanel
        key={offer.key}
        offers={[offer]}
        commercial={item.token?.commercialRights === "sold"}
        disabled={busy}
        onAccept={(chosen) => void moves.start(item, { kind: "accept", offer: chosen }, holder)}
        onCancel={() => setAcceptingKey(null)}
      />
    );
  }

  return (
    <CollectSheet title="Offers" onClose={close} footer={footer}>
      {offers.received.length ? (
        <section>
          <h3 className={HEADING}>On your artworks</h3>
          <ul>
            {offers.received.map((on) => (
              <OfferLine key={on.offer.key} on={on} now={now}>
                <div className="flex shrink-0 flex-col items-end gap-1.5">
                  <Button variant="solid" className="disabled:opacity-60" disabled={busy || current !== null} onClick={() => setAcceptingKey(on.offer.key)}>
                    Accept
                  </Button>
                  <span className="text-xs text-muted-foreground">
                    <WalletLink address={on.offer.maker} />
                  </span>
                </div>
              </OfferLine>
            ))}
          </ul>
        </section>
      ) : null}
      {offers.made.length ? (
        <section>
          <h3 className={HEADING}>Your offers</h3>
          <ul>
            {offers.made.map((on) => (
              <OfferLine key={on.offer.key} on={on} now={now}>
                <Button className="shrink-0 disabled:opacity-60" disabled={busy || current !== null} onClick={() => takeBack(on)}>
                  {isExpired(on.offer, now) ? "Get your tez back" : "Withdraw"}
                </Button>
              </OfferLine>
            ))}
          </ul>
        </section>
      ) : null}
      {!offers.received.length && !offers.made.length ? <p className="py-6 text-sm text-muted-foreground">No offers now.</p> : null}
    </CollectSheet>
  );
}
