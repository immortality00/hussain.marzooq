import type { Db } from "mongodb";
import { noStoreJson } from "@/app/api/_lib/common";
import { readJsonObject } from "@/app/api/_lib/json-body";
import { getClientAddress } from "@/app/api/_lib/public-form-security";
import { revalidatePublicTree } from "@/app/api/_lib/revalidate";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { fromAnotherSite } from "@/lib/auth/same-site";
import { getDb } from "@/lib/server/db";
import { mintingOpen } from "@/lib/server/nft-collection";
import { findListedArtwork, type ListedArtwork } from "@/lib/server/nft-listing";
import { readResaleAsk, refreshResale } from "@/lib/server/nft-resale";
import { toPublicNftItems } from "@/lib/server/public-nfts";
import { consumeFixedWindowRateLimit } from "@/lib/server/request-guards";

export const dynamic = "force-dynamic";

// A collector's listing of an artwork minted here, read from objkt's marketplace contract just before the NFT window
// buys it (NFT3h): what it sells, its price, the copies the seller still holds, and that it pays the artist's
// royalty. The confirmation afterwards is the listing route's (the collection's transfer names the token). Public,
// so same-site only and limited per visitor and for the whole site; every fact comes from TzKT. A refusal carries
// the artwork with its listings brought up to date.

const WINDOW_MS = 10 * 60_000;
const PER_VISITOR = 60;
const SITE_WIDE = 300;

const refuse = (status: number, error: string) => noStoreJson({ ok: false, error }, { status });

/**
 * The artwork with its collectors' listings brought up to date, sent back with a refusal: a card still offering a
 * listing that sold drops it at once, and so does the next page anyone loads (NFT2d Gate 2, 2026-12-17). Null when
 * that fails — the refusal stands either way.
 */
async function refreshedArtwork(db: Db, artwork: ListedArtwork) {
  const fresh = await refreshResale(db, artwork);
  if (fresh.changed) revalidatePublicTree("/nft");
  const [item] = await toPublicNftItems(db, [fresh.doc]);
  return item ?? null;
}

/** An ask id: a whole number, as text or a number. */
function askIdOf(value: unknown): number | null {
  const raw = typeof value === "number" ? String(value) : value;
  return typeof raw === "string" && /^\d{1,15}$/.test(raw) ? Number(raw) : null;
}

async function handlePost(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (fromAnotherSite(req)) return refuse(403, "Not allowed.");
  const { id } = await ctx.params;
  if (!/^[0-9a-f]{24}$/i.test(id)) return refuse(400, "Invalid id.");
  const body = await readJsonObject(req, 1024);
  if (!body) return refuse(400, "Send a JSON object.");
  const askId = askIdOf(body.ask);
  if (askId === null) return refuse(400, "Invalid listing.");
  // Nothing is bought here where minting isn't open (hussain.art while the contracts are on a test network).
  if (!mintingOpen()) return refuse(404, "This artwork isn't sold here.");

  const visitor = await consumeFixedWindowRateLimit({ bucket: "nft-resale", key: getClientAddress(req), limit: PER_VISITOR, windowMs: WINDOW_MS });
  if (visitor.limited) return refuse(429, "Too many requests. Try again in a few minutes.");
  const site = await consumeFixedWindowRateLimit({ bucket: "nft-resale-site", key: "all", limit: SITE_WIDE, windowMs: WINDOW_MS });
  if (site.limited) return refuse(429, "Too many requests. Try again in a few minutes.");

  const db = await getDb();
  const artwork = await findListedArtwork(db, id);
  const royaltyPercent = artwork?.doc.mint?.royaltyPercent;
  if (!artwork || typeof royaltyPercent !== "number") return refuse(404, "This artwork isn't sold here.");

  try {
    const read = await readResaleAsk(artwork.tokenId, askId, royaltyPercent);
    if (read.state === "ok") return noStoreJson({ ok: true, ask: read.ask });
    const item = await refreshedArtwork(db, artwork).catch((error: unknown) => {
      console.error("[nft-resale] the listings couldn't be brought up to date", error);
      return null;
    });
    return noStoreJson({ ok: false, error: read.reason, item }, { status: 409 });
  } catch (error) {
    if (error instanceof Error && /TzKT/.test(error.message)) {
      console.error("[nft-resale] TzKT", error.message);
      return refuse(502, "The chain can't be read right now. Try again shortly.");
    }
    throw error;
  }
}

export const POST = withRouteErrors(handlePost);
