import { after } from "next/server";
import { revalidateNftHistory } from "@/app/api/_lib/revalidate";
import { noStoreJson } from "@/app/api/_lib/common";
import { readJsonObject } from "@/app/api/_lib/json-body";
import { getClientAddress } from "@/app/api/_lib/public-form-security";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { fromAnotherSite } from "@/lib/auth/same-site";
import { getDb } from "@/lib/server/db";
import { artworkActivity } from "@/lib/server/nft-activity";
import { keepHistory } from "@/lib/server/nft-kept";
import { findListedArtwork } from "@/lib/server/nft-listing";
import { consumeFixedWindowRateLimit } from "@/lib/server/request-guards";

export const dynamic = "force-dynamic";

// The NFT window asks here when it opens an artwork minted on hussain.art: its history (created, listed,
// collected, sent, resold — when, by whom, for how much) and the collectors' resale listings of it. Public and
// read-only: same-site, limited per visitor and for the whole site.

const WINDOW_MS = 10 * 60_000;
const PER_VISITOR = 60;
const SITE_WIDE = 600;

const refuse = (status: number, error: string) => noStoreJson({ ok: false, error }, { status });

async function handlePost(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (fromAnotherSite(req)) return refuse(403, "Not allowed.");
  const { id } = await ctx.params;
  if (!/^[0-9a-f]{24}$/i.test(id)) return refuse(400, "Invalid id.");
  if (!(await readJsonObject(req, 1024))) return refuse(400, "Send a JSON object.");

  const visitor = await consumeFixedWindowRateLimit({ bucket: "nft-activity", key: getClientAddress(req), limit: PER_VISITOR, windowMs: WINDOW_MS });
  if (visitor.limited) return refuse(429, "Too many requests. Try again in a few minutes.");
  const site = await consumeFixedWindowRateLimit({ bucket: "nft-activity-site", key: "all", limit: SITE_WIDE, windowMs: WINDOW_MS });
  if (site.limited) return refuse(429, "Too many requests. Try again in a few minutes.");

  const db = await getDb();
  const artwork = await findListedArtwork(db, id);
  const metadataUri = artwork?.doc.nft?.onchain?.metadataUri;
  if (!artwork || typeof metadataUri !== "string") return refuse(404, "This artwork isn't on the chain.");

  try {
    const { complete, ...activity } = await artworkActivity({ tokenId: artwork.tokenId, metadataUri });
    // Kept for the next window, which shows it as it opens.
    after(async () => {
      if (complete && (await keepHistory(db, artwork.tokenId, activity.history, new Date()))) revalidateNftHistory();
    });
    return noStoreJson({ ok: true, ...activity });
  } catch (error) {
    if (error instanceof Error && /TzKT/.test(error.message)) {
      console.error("[nft-activity] TzKT", error.message);
      return refuse(502, "The chain can't be read right now. Try again shortly.");
    }
    throw error;
  }
}

export const POST = withRouteErrors(handlePost);
