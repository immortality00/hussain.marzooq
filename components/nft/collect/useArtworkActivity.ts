"use client";

import { useEffect, useState } from "react";
import { readActivity, readPatiently, type ArtworkActivityReply } from "@/lib/client/nft-public-api";
import { resaleSummary, type ResaleListing } from "@/lib/nft/history";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import { useCollect } from "./CollectProvider";

/** An artwork's history and collectors' listings as its window holds them: reading, read, or why not. */
export type ArtworkActivity =
  | { state: "none" }
  | { state: "reading" }
  | { state: "read"; data: ArtworkActivityReply }
  | { state: "failed"; error: string };

/**
 * An artwork minted here as the chain tells it — its history and collectors' listings of it — read when its window
 * opens, and again once a purchase of it is confirmed (from the sale or a collector's listing), so a listing bought out
 * leaves and the history gains its row; and whenever the page gets a newer copy of the artwork (`token.readAt`), such
 * as the one a refused listing comes back with. Shared by the window's side panel and its footer. "none" for an NFT
 * not minted here.
 */
export function useArtworkActivity(item: PublicNftItem): ArtworkActivity {
  const minted = Boolean(item.token);
  const [read, setRead] = useState<{ id: string; activity: ArtworkActivity } | null>(null);
  const phase = useCollect()?.purchase.phaseOf(item.id);
  const bought = phase?.kind === "done" ? phase.hash : null;
  const readAt = item.token?.readAt ?? null;

  useEffect(() => {
    if (!minted) return;
    let live = true;
    readPatiently(() => readActivity(item.id), () => live)
      .then((data) => live && setRead({ id: item.id, activity: { state: "read", data } }))
      .catch(
        (error: unknown) =>
          live && setRead({ id: item.id, activity: { state: "failed", error: error instanceof Error ? error.message : "The history couldn't be read." } })
      );
    return () => {
      live = false;
    };
  }, [item.id, minted, bought, readAt]);

  if (!minted) return { state: "none" };
  return read?.id === item.id ? read.activity : { state: "reading" };
}

/**
 * Collectors' listings of the artwork for its window: as just read from the chain, else the cheapest few the page
 * kept, so Buy is there as the window opens. Buying reads the listing again from the chain first.
 */
export function listingsOf(item: PublicNftItem, activity: ArtworkActivity): ResaleListing[] {
  return activity.state === "read" ? activity.data.resale : (item.token?.resale?.offers ?? []);
}

/**
 * The artwork with collectors' listings as its window just read them, in place of those the page last synced (every
 * few minutes): its price ("… on secondary") and its badge follow a listing at once.
 */
export function withListings(item: PublicNftItem, activity: ArtworkActivity): PublicNftItem {
  if (activity.state !== "read" || !item.token) return item;
  return { ...item, token: { ...item.token, resale: resaleSummary(activity.data.resale) } };
}
