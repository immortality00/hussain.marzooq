import type { Db } from "mongodb";
import { after } from "next/server";
import { noStoreJson } from "@/app/api/_lib/common";
import { readJsonObject } from "@/app/api/_lib/json-body";
import { getClientAddress } from "@/app/api/_lib/public-form-security";
import { revalidatePublicTree } from "@/app/api/_lib/revalidate";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { fromAnotherSite } from "@/lib/auth/same-site";
import { royaltyBpsOf } from "@/lib/nft/market-offers";
import { keepMarketOfferAlerts } from "@/lib/server/alerts/market-offers";
import { getDb } from "@/lib/server/db";
import { mintingOpen } from "@/lib/server/nft-collection";
import { findListedArtwork, type ListedArtwork } from "@/lib/server/nft-listing";
import { readMarketOffer } from "@/lib/server/nft-market-offers";
import { syncMarketOffers } from "@/lib/server/nft-market-sync";
import { toPublicNftItems } from "@/lib/server/public-nfts";
import { consumeFixedWindowRateLimit } from "@/lib/server/request-guards";

export const dynamic = "force-dynamic";

// An offer made on objkt, read from its marketplace just before a holder accepts it here (NFT3k): that it is still
// open, for this artwork, that its money is there, and that it pays the artist's royalty. The confirmation afterwards is
// the listing route's (the collection's transfer names the token). Public, so same-site only and limited per visitor and
// for the whole site; every fact comes from TzKT. A refusal carries the artwork with its offers brought up to date.

const WINDOW_MS = 10 * 60_000;
const PER_VISITOR = 60;
const SITE_WIDE = 300;

const refuse = (status: number, error: string) => noStoreJson({ ok: false, error }, { status });

async function refreshedArtwork(db: Db, artwork: ListedArtwork) {
  const read = await syncMarketOffers(db);
  if (read.changed) revalidatePublicTree("/nft");
  after(() => keepMarketOfferAlerts(db, read, new Date()));
  const doc = await db.collection("media").findOne({ _id: artwork.doc._id });
  const [item] = await toPublicNftItems(db, [doc ?? artwork.doc]);
  return item ?? null;
}

/** An offer's number: whole, as text or a number. */
function offerIdOf(value: unknown): number | null {
  const raw = typeof value === "number" ? String(value) : value;
  return typeof raw === "string" && /^\d{1,15}$/.test(raw) ? Number(raw) : null;
}

async function handlePost(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (fromAnotherSite(req)) return refuse(403, "Not allowed.");
  const { id } = await ctx.params;
  if (!/^[0-9a-f]{24}$/i.test(id)) return refuse(400, "Invalid id.");
  const body = await readJsonObject(req, 1024);
  if (!body) return refuse(400, "Send a JSON object.");
  const offerId = offerIdOf(body.offer);
  if (offerId === null) return refuse(400, "Invalid offer.");
  // Nothing is sold here where minting isn't open (hussain.art while the contracts are on a test network).
  if (!mintingOpen()) return refuse(404, "This artwork isn't sold here.");

  const visitor = await consumeFixedWindowRateLimit({ bucket: "nft-market-offer", key: getClientAddress(req), limit: PER_VISITOR, windowMs: WINDOW_MS });
  if (visitor.limited) return refuse(429, "Too many requests. Try again in a few minutes.");
  const site = await consumeFixedWindowRateLimit({ bucket: "nft-market-offer-site", key: "all", limit: SITE_WIDE, windowMs: WINDOW_MS });
  if (site.limited) return refuse(429, "Too many requests. Try again in a few minutes.");

  const db = await getDb();
  const artwork = await findListedArtwork(db, id);
  if (!artwork || typeof artwork.doc.mint?.royaltyPercent !== "number") return refuse(404, "This artwork isn't sold here.");

  try {
    const floorMutez = Number(artwork.doc.nft?.chain?.facts?.edition?.floorMutez) || 0;
    const read = await readMarketOffer(offerId, { tokenId: artwork.tokenId, royaltyBps: royaltyBpsOf(artwork.doc.mint.royaltyPercent), floorMutez });
    if (read.state === "ok") return noStoreJson({ ok: true, offer: read.offer });
    const item = await refreshedArtwork(db, artwork).catch((error: unknown) => {
      console.error("[nft-market-offer] the offers couldn't be brought up to date", error);
      return null;
    });
    return noStoreJson({ ok: false, error: read.reason, item }, { status: 409 });
  } catch (error) {
    if (error instanceof Error && /TzKT/.test(error.message)) {
      console.error("[nft-market-offer] TzKT", error.message);
      return refuse(502, "The chain can't be read right now. Try again shortly.");
    }
    throw error;
  }
}

export const POST = withRouteErrors(handlePost);
