import { noStoreJson } from "@/app/api/_lib/common";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { getDb } from "@/lib/server/db";
import { readArtworkOffers } from "@/lib/server/nft-offers";
import { nftGate, refuse, routeId, upstreamError } from "../../../_lib/nft-route";
import { findMintedItem } from "../../_lib/minted-item";

export const dynamic = "force-dynamic";

/**
 * The offers still holding tez on a minted artwork, and its royalty for offers, read fresh from the offers contract
 * (NFT3i): the token panel lists them, and Close and Retire ask again right before the wallet opens — an artwork's
 * copies are never destroyed while an offer on it holds its maker's tez.
 */
async function handleGet(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await nftGate("nft-token-offers", 300, { needsMinting: false });
  if (gate) return gate;
  const id = await routeId(ctx);
  if (!id) return refuse(400, "Invalid id");
  const minted = await findMintedItem(await getDb(), id);
  if (!minted) return refuse(404, "This artwork isn't registered from this site.");
  try {
    return noStoreJson({ ok: true, ...(await readArtworkOffers(minted.tokenId, { fresh: true })) });
  } catch (error) {
    return upstreamError(error);
  }
}

export const GET = withRouteErrors(handleGet);
