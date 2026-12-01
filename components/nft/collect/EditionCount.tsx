"use client";

import { RollingNumber } from "@/components/shared/RollingNumber";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import { collectedCount, editionSubline } from "../lib";

/**
 * An edition as the chain holds it: "7 of 25 collected" for an artwork minted here, its count rolling to the
 * new number after a purchase (reel 03), and its owners. Any other NFT keeps its own line.
 */
export function EditionCount({ item }: { item: PublicNftItem }) {
  const collected = collectedCount(item);
  if (collected === null || item.nft.editionType === "1/1") {
    return <div className="mt-1 text-sm text-muted-foreground">{editionSubline(item)}</div>;
  }
  const cap = item.token?.facts?.edition?.cap ?? null;
  const owners = item.token?.holders ?? null;
  return (
    <div className="mt-1 space-y-0.5 text-sm text-muted-foreground">
      <div>
        <RollingNumber value={collected} />
        {cap !== null ? ` of ${cap} collected` : " collected"}
      </div>
      {owners ? <div>{owners === 1 ? "1 owner" : `${owners} owners`}</div> : null}
    </div>
  );
}
