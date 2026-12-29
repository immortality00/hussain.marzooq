"use client";

import { useEffect, useState } from "react";
import { useKeptHistory } from "@/lib/client/nft-histories";
import { readActivity, readPatiently, type ArtworkActivityReply } from "@/lib/client/nft-public-api";
import { resaleSummary, type HistoryRow, type ResaleListing } from "@/lib/nft/history";
import type { MarketOffer } from "@/lib/nft/market-offers";
import type { OpenOffer } from "@/lib/nft/offers";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import { useCollect } from "./CollectProvider";

/** An artwork minted here as its window shows it; null for an NFT not minted here. */
export type ArtworkActivity = {
  history: { state: "reading" } | { state: "read"; rows: HistoryRow[] } | { state: "failed"; error: string };
  /** Collectors' listings and the offers still holding tez: as just read, else those the page has. */
  resale: ResaleListing[];
  offers: OpenOffer[];
  /** What a holder accepting an offer pays, in basis points; null when none is recorded. */
  offersRoyalty: number | null;
  /** Offers made on objkt. */
  marketOffers: MarketOffer[];
  /** The listings are the chain's own, read for this copy of the artwork. */
  live: boolean;
};

type Read = { id: string; readAt: string | null; data: ArtworkActivityReply | null; error: string | null };

// Each artwork as last read in this visit: its window shows that when it opens again, then reads the chain.
const lastRead = new Map<string, Read>();

/**
 * An artwork's history, collectors' listings of it and the offers on it. Everything the site already has shows at once
 * (Hussain, NFT3i Gate 2: "the chain details are not instant"): the offers and listings kept with the artwork, the
 * history the page loaded. The chain is read behind it when the window opens, and again once a purchase, a send, a burn
 * or an offer is confirmed, and whenever the page gets a newer copy of the artwork (`token.readAt`), such as the one a
 * refused listing comes back with. Shared by the window's side panel and its footer.
 */
export function useArtworkActivity(item: PublicNftItem): ArtworkActivity | null {
  const minted = Boolean(item.token);
  const [read, setRead] = useState<Read | null>(null);
  const kept = useKeptHistory(item.id);
  const collect = useCollect();
  const phase = collect?.purchase.phaseOf(item.id);
  const move = collect?.moves.phaseOf(item.id);
  // A confirmed purchase, send, burn or offer of it: read again, so its rows, listings and offers follow at once.
  const bought = phase?.kind === "done" ? phase.hash : move?.kind === "done" ? move.hash : null;
  const readAt = item.token?.readAt ?? null;

  useEffect(() => {
    if (!minted) return;
    let live = true;
    readPatiently(() => readActivity(item.id), () => live)
      .then((data) => {
        const next: Read = { id: item.id, readAt, data, error: null };
        lastRead.set(item.id, next);
        if (live) setRead(next);
      })
      .catch((error: unknown) => {
        const words = error instanceof Error ? error.message : "The history couldn't be read.";
        if (live) setRead((before) => ({ id: item.id, readAt, data: before?.id === item.id ? before.data : null, error: words }));
      });
    return () => {
      live = false;
    };
  }, [item.id, minted, bought, readAt]);

  if (!item.token) return null;
  const mine = read?.id === item.id ? read : (lastRead.get(item.id) ?? null);
  // The page's copy of the artwork can be newer than the last read (an offer just made): its own facts win then.
  const data = mine?.data && mine.readAt === readAt ? mine.data : null;
  const rows = mine?.data?.history ?? kept;
  return {
    history: rows ? { state: "read", rows } : mine?.error ? { state: "failed", error: mine.error } : { state: "reading" },
    resale: data?.resale ?? item.token.resale?.offers ?? [],
    offers: data?.offers ?? item.token.facts?.offers ?? [],
    offersRoyalty: data?.offersRoyalty ?? item.token.facts?.offersRoyalty ?? null,
    marketOffers: data?.marketOffers ?? item.token.marketOffers,
    live: data !== null,
  };
}

/**
 * The artwork with collectors' listings as its window just read them, in place of those the page last synced (every
 * few minutes): its price ("… on secondary") and its badge follow a listing at once.
 */
export function withListings(item: PublicNftItem, activity: ArtworkActivity | null): PublicNftItem {
  if (!activity?.live || !item.token) return item;
  return { ...item, token: { ...item.token, resale: resaleSummary(activity.resale) } };
}
