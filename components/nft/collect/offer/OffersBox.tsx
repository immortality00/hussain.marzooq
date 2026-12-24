"use client";

import { useNow } from "@/hooks/useNow";
import { isExpired, type OpenOffer } from "@/lib/nft/offers";
import { localDateTime } from "@/lib/nft/time-left";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import { NftBox } from "../../NftBox";
import { useCollect } from "../CollectProvider";
import { TezPrice } from "../TezPrice";
import { QUIET_LINK, WalletLink } from "../WalletLink";

const ACTION = `hm-press hm-press-quick text-xs font-medium underline underline-offset-4 disabled:opacity-60 ${QUIET_LINK}`;

/**
 * The offers still holding tez on an artwork (NFT3i), highest first: the amount, who made it and until when. The
 * connected wallet's own offer carries Withdraw, or, once expired, Get your tez back; its progress shows in the footer.
 */
export function OffersBox({ item, offers }: { item: PublicNftItem; offers: OpenOffer[] }) {
  const collect = useCollect();
  const now = useNow();
  if (!offers.length) return null;
  const me = collect?.collector.address ?? null;
  const busy = Boolean(collect?.busy);
  const sorted = [...offers].sort((a, b) => b.amountMutez - a.amountMutez || a.id - b.id);

  return (
    <NftBox title="Offers">
      <ol>
        {sorted.map((offer) => {
          const expired = now !== null && isExpired(offer, new Date(now));
          const mine = me !== null && offer.maker === me;
          return (
            <li key={offer.id} className="space-y-1 border-t border-border py-2.5 first:border-t-0 first:pt-0 last:pb-0">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="font-semibold">
                  <TezPrice mutez={offer.amountMutez} />
                </span>
                {mine && collect ? (
                  <button
                    type="button"
                    disabled={busy}
                    className={ACTION}
                    onClick={() =>
                      void collect.moves.start(item, expired ? { kind: "return", offerIds: [offer.id] } : { kind: "withdraw", offerId: offer.id }, offer.maker)
                    }
                  >
                    {expired ? "Get your tez back" : "Withdraw"}
                  </button>
                ) : null}
              </div>
              <div className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
                <WalletLink address={offer.maker} />
                <span>{expired ? `Expired ${localDateTime(offer.expiry)}` : `Until ${localDateTime(offer.expiry)}`}</span>
              </div>
            </li>
          );
        })}
      </ol>
    </NftBox>
  );
}
