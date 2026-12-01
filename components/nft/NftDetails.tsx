"use client";

import type { PublicNftItem } from "@/lib/server/public-nfts";
import type { TagLinks } from "@/components/media/types";
import { AppearanceEntries, DetailRows, PeopleChips, TagChips } from "@/components/media/DetailParts";
import { tagChipsOf, tagDisciplineOf } from "@/components/media/utils";
import { editionLabel } from "./lib";
import { NftPrice } from "./NftPrice";
import { NftHistoryRows, NftTokenRows } from "./NftTokenDetails";
import { EditionCount } from "./collect/EditionCount";
import { NftActivity } from "./collect/NftActivity";
import { NftBox } from "./NftBox";

/** The NFT popup's side panel. Its status sits on the artwork, as on the card. */
export function NftDetails({ item, tagLinks }: { item: PublicNftItem; tagLinks?: TagLinks }) {
  const tags = tagChipsOf(item.tags, tagLinks, tagDisciplineOf(item.mediaType));
  const exhibited = item.appearances.filter((a) => a.kind === "exhibited");
  const featured = item.appearances.filter((a) => a.kind === "featured");

  return (
    <div className="space-y-5">
      {item.description ? (
        <NftBox title="Description">
          <div className="whitespace-pre-wrap text-sm leading-6 text-muted-foreground wrap-anywhere">
            {item.description}
          </div>
        </NftBox>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <NftBox title="Price">
          <div className="text-lg font-semibold">
            <NftPrice item={item} />
          </div>
        </NftBox>
        <NftBox title="Edition">
          <div className="text-lg font-semibold">{editionLabel(item)}</div>
          <EditionCount item={item} />
        </NftBox>
      </div>

      <NftBox title="Details">
        <DetailRows
          rows={[
            ["Year", item.year ? String(item.year) : null],
            ["Currency", item.nft.currency],
            ["Location", item.location],
            ["Event", item.event],
          ]}
        />
      </NftBox>

      {item.token ? (
        <NftBox title="Token">
          <NftTokenRows token={item.token} />
        </NftBox>
      ) : null}

      {item.token ? <NftActivity key={item.id} item={item} /> : null}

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
