"use client";

import { useNow } from "@/hooks/useNow";
import { objktTokenUrl } from "@/lib/nft/tezos-contracts";
import type { ListedOffer } from "@/lib/nft/market-offers";
import { isExpired } from "@/lib/nft/offers";
import { localDateTime } from "@/lib/nft/time-left";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import { NftBox } from "../../NftBox";
import { useCollect } from "../CollectProvider";
import { TezPrice } from "../TezPrice";
import { QUIET_LINK, WalletLink } from "../WalletLink";
import { OnObjkt } from "./OnObjkt";

const ACTION = `hm-press hm-press-quick text-xs font-medium underline underline-offset-4 disabled:opacity-60 ${QUIET_LINK}`;

/**
 * The offers on an artwork, highest first: the amount, who made it and until when. The connected wallet's own offer
 * (NFT3i) carries Withdraw, or, once expired, Get your tez back; its progress shows in the footer. One made on objkt
 * (NFT3k) says so, and its maker takes it back there.
 */
export function OffersBox({ item, offers }: { item: PublicNftItem; offers: ListedOffer[] }) {
  const collect = useCollect();
  const now = useNow();
  if (!offers.length) return null;
  const me = collect?.collector.address ?? null;
  const busy = Boolean(collect?.busy);

  return (
    <NftBox title="Offers">
      <ol>
        {offers.map((offer) => {
          const expired = now !== null && isExpired(offer, new Date(now));
          const mine = me !== null && offer.maker === me;
          return (
            <li key={offer.key} className="space-y-1 border-t border-border py-2.5 first:border-t-0 first:pt-0 last:pb-0">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="font-semibold">
                  <TezPrice mutez={offer.amountMutez} currency={offer.currency} /> {offer.on === "objkt" ? <OnObjkt /> : null}
                </span>
                {mine && offer.on === "objkt" ? (
                  <a href={objktTokenUrl(item.token!.tokenId)} target="_blank" rel="noopener noreferrer" data-no-transition className={ACTION}>
                    Open on objkt
                  </a>
                ) : mine && collect ? (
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
                <span>{offer.expiry ? `${expired ? "Expired" : "Until"} ${localDateTime(offer.expiry)}` : "No end"}</span>
              </div>
            </li>
          );
        })}
      </ol>
    </NftBox>
  );
}
