import { after } from "next/server";
import { noStoreJson } from "@/app/api/_lib/common";
import { revalidateNftHistory } from "@/app/api/_lib/revalidate";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { getDb } from "@/lib/server/db";
import { artworkActivity } from "@/lib/server/nft-activity";
import { keepHistory } from "@/lib/server/nft-kept";
import { nftGate, refuse, routeId, upstreamError } from "../../../_lib/nft-route";
import { findMintedItem } from "../../_lib/minted-item";

export const dynamic = "force-dynamic";

/** A minted artwork's history from the chain, for the pop-up of an offer on it (a hidden artwork has one too). */
async function handleGet(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await nftGate("nft-token-activity", 300, { needsMinting: false });
  if (gate) return gate;
  const id = await routeId(ctx);
  if (!id) return refuse(400, "Invalid id");
  const db = await getDb();
  const minted = await findMintedItem(db, id);
  const metadataUri = minted?.doc.nft?.onchain?.metadataUri;
  if (!minted || typeof metadataUri !== "string") return refuse(404, "This artwork isn't registered from this site.");
  try {
    const { history, complete } = await artworkActivity({ tokenId: minted.tokenId, metadataUri });
    after(async () => {
      if (complete && (await keepHistory(db, minted.tokenId, history, new Date()))) revalidateNftHistory();
    });
    return noStoreJson({ ok: true, history });
  } catch (error) {
    return upstreamError(error);
  }
}

export const GET = withRouteErrors(handleGet);
