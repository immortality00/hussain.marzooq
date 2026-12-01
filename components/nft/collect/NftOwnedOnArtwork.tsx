"use client";

import type { PublicNftItem } from "@/lib/server/public-nfts";
import { useOwnership } from "./CollectProvider";
import { NftOwnedBadge } from "./NftOwnedBadge";

/** The "You own …" label for one artwork, as the page's connected wallet stands with it (nothing when it holds none). */
export function NftOwnedOnArtwork({ item, long = false }: { item: PublicNftItem; long?: boolean }) {
  const { owned, collecting, single } = useOwnership(item);
  return <NftOwnedBadge count={owned} single={single} collecting={collecting} long={long} />;
}
