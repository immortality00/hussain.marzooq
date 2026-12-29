"use client";

import type { PublicNftItem } from "@/lib/server/public-nfts";
import type { TagLinks } from "@/components/media/types";
import { AppearanceEntries, DetailRows, PeopleChips, TagChips } from "@/components/media/DetailParts";
import { tagChipsOf, tagDisciplineOf } from "@/components/media/utils";
import { listedOffers } from "@/lib/nft/market-offers";
import { editionLabel } from "./lib";
import { NftPrice } from "./NftPrice";
import { NftHistoryRows, NftTokenRows } from "./NftTokenDetails";
import { EditionCount } from "./collect/EditionCount";
import { NftHistory } from "./collect/NftHistory";
import { OffersBox } from "./collect/offer/OffersBox";
import { ResaleRows } from "./collect/resale/ResaleRows";
import type { ArtworkActivity } from "./collect/useArtworkActivity";
import { NftBox } from "./NftBox";

/**
 * The NFT popup's side panel, the important first (Hussain, NFT3i Gate 2: "the important details are always in the
 * bottom"): the price with its currency and the edition, the offers and collectors' listings, then everything else. Its
 * status sits on the artwork, as on the card. `activity`: what the window knows of its history, listings and offers.
 */
export function NftDetails({ item, tagLinks, activity }: { item: PublicNftItem; tagLinks?: TagLinks; activity: ArtworkActivity | null }) {
  const tags = tagChipsOf(item.tags, tagLinks, tagDisciplineOf(item.mediaType));
  const exhibited = item.appearances.filter((a) => a.kind === "exhibited");
  const featured = item.appearances.filter((a) => a.kind === "featured");
  const details: [string, string | null][] = [
    ["Year", item.year ? String(item.year) : null],
    ["Location", item.location],
    ["Event", item.event],
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        <NftBox title="Price">
          <div className="text-lg leading-snug font-semibold">
            <NftPrice item={item} named />
          </div>
        </NftBox>
        <NftBox title="Edition">
          <div className="text-lg leading-snug font-semibold">{editionLabel(item)}</div>
          <EditionCount item={item} />
        </NftBox>
      </div>

      {activity ? <OffersBox item={item} offers={listedOffers(activity.offers, activity.offersRoyalty, activity.marketOffers)} /> : null}

      {activity?.resale.length ? (
        <NftBox title="In secondary">
          <ResaleRows item={item} listings={activity.resale} />
        </NftBox>
      ) : null}

      {item.description ? (
        <NftBox title="Description">
          <div className="whitespace-pre-wrap text-sm leading-6 text-muted-foreground wrap-anywhere">{item.description}</div>
        </NftBox>
      ) : null}

      {details.some(([, value]) => value) ? (
        <NftBox title="Details">
          <DetailRows rows={details} />
        </NftBox>
      ) : null}

      {item.token ? (
        <NftBox title="Token">
          <NftTokenRows token={item.token} />
        </NftBox>
      ) : null}

      {activity ? <NftHistory history={activity.history} /> : null}

      {item.token?.history.length ? (
        <NftBox title="Exhibitions and publications">
          <NftHistoryRows history={item.token.history} />
        </NftBox>
      ) : null}

      {item.people.length ? (
        <NftBox title="People">
          <PeopleChips people={item.people} />
        </NftBox>
      ) : null}

      {tags.length ? (
        <NftBox title="Tags">
          <TagChips tags={tags} />
        </NftBox>
      ) : null}

      {exhibited.length ? (
        <NftBox title="Exhibited">
          <AppearanceEntries items={exhibited} />
        </NftBox>
      ) : null}

      {featured.length ? (
        <NftBox title="Featured">
          <AppearanceEntries items={featured} />
        </NftBox>
      ) : null}
    </div>
  );
}
