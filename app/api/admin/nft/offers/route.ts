import { after } from "next/server";
import { noStoreJson } from "@/app/api/_lib/common";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { isWalletAddress } from "@/lib/nft/tezos-contracts";
import { keepOfferAlerts } from "@/lib/server/alerts/offers";
import { getDb } from "@/lib/server/db";
import { unnamedArtwork } from "@/lib/server/nft-names";
import { offeredArtworks } from "@/lib/server/nft-offers";
import { nftGate, refuse, upstreamError } from "../_lib/nft-route";

export const dynamic = "force-dynamic";

/**
 * Every offer still holding its maker's tez, by artwork (Collections → Offers), read fresh from the chain. `wallet`,
 * the connected one, tells which of them it can accept for a copy it holds itself. Each has its alert from here on, and
 * the alert of one that has ended is back to normal.
 */
async function handleGet(req: Request) {
  const gate = await nftGate("nft-offers", 300, { needsMinting: false });
  if (gate) return gate;
  const wallet = new URL(req.url).searchParams.get("wallet");
  if (wallet !== null && !isWalletAddress(wallet)) return refuse(400, "Invalid wallet address.");
  const db = await getDb();
  const readAt = new Date();
  try {
    const artworks = await offeredArtworks(db, wallet);
    const offered = artworks.map(({ tokenId, title, offers }) => ({ tokenId, title: title === unnamedArtwork(tokenId) ? null : title, offers }));
    after(() => keepOfferAlerts(db, offered, new Date(), { readAt }));
    return noStoreJson({ ok: true, artworks });
  } catch (error) {
    return upstreamError(error);
  }
}

export const GET = withRouteErrors(handleGet);
