import { after } from "next/server";
import type { Db, Document } from "mongodb";
import { noStoreJson } from "@/app/api/_lib/common";
import { readJsonObject } from "@/app/api/_lib/json-body";
import { getClientAddress } from "@/app/api/_lib/public-form-security";
import { revalidatePublicTree } from "@/app/api/_lib/revalidate";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { fromAnotherSite } from "@/lib/auth/same-site";
import { getDb } from "@/lib/server/db";
import { mintingOpen } from "@/lib/server/nft-collection";
import { isWalletAddress } from "@/lib/nft/tezos-contracts";
import { storedChainState } from "@/lib/nft/token-state";
import { keepMarketOfferAlerts } from "@/lib/server/alerts/market-offers";
import { keepOfferAlerts } from "@/lib/server/alerts/offers";
import { OPERATION_HASH } from "@/lib/server/nft-draft-chain";
import { forgetAfterOperation, walletHoldings } from "@/lib/server/nft-activity";
import { checkTokenOperation, findListedArtwork, refreshListedArtwork } from "@/lib/server/nft-listing";
import { syncMarketOffers } from "@/lib/server/nft-market-sync";
import { refreshResale } from "@/lib/server/nft-resale";
import { tzktHeadLevel } from "@/lib/server/tzkt";
import { toPublicNftItems } from "@/lib/server/public-nfts";
import { consumeFixedWindowRateLimit } from "@/lib/server/request-guards";
import { scheduleContractCheck } from "@/lib/server/watch/soon";

export const dynamic = "force-dynamic";

// The NFT page's Buy panel asks here: before a purchase, for the artwork as the chain holds it now; after a
// purchase (from the sale, or a collector's listing on objkt), a send or a burn of its copies, with the operation's hash, until TzKT shows it applied (the browser
// asks again: nothing here waits). With `wallet`, also how many copies that wallet has bought of it (its limit per
// wallet counts them). Every fact comes from TzKT. Public, so same-site only and limited per visitor and for the
// whole site.

const WINDOW_MS = 10 * 60_000;
const PER_VISITOR = 60;
const SITE_WIDE = 300;

const refuse = (status: number, error: string) => noStoreJson({ ok: false, error }, { status });

/** An offer just made on it has its alert at once, not only when the watch comes by. */
function keepOffersOf(db: Db, doc: Document) {
  const tokenId = doc.nft?.onchain?.tokenId;
  const offers = storedChainState(tokenId, doc.nft?.chain?.facts, doc.nft?.chain?.readAt)?.offers ?? [];
  const title = typeof doc.title === "string" && doc.title.trim() ? doc.title : null;
  if (offers.length) after(() => keepOfferAlerts(db, [{ tokenId, title, offers }], new Date()));
}

async function handlePost(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (fromAnotherSite(req)) return refuse(403, "Not allowed.");
  const { id } = await ctx.params;
  if (!/^[0-9a-f]{24}$/i.test(id)) return refuse(400, "Invalid id.");
  const body = await readJsonObject(req, 1024);
  if (!body) return refuse(400, "Send a JSON object.");
  const hash = body.hash;
  if (hash !== undefined && (typeof hash !== "string" || !OPERATION_HASH.test(hash))) return refuse(400, "Invalid operation.");
  const wallet = body.wallet;
  if (wallet !== undefined && (typeof wallet !== "string" || !isWalletAddress(wallet))) return refuse(400, "Invalid wallet address.");
  // Nothing is sold on a site where minting isn't open (hussain.art while the contracts are on a test network).
  if (!mintingOpen()) return refuse(404, "This artwork isn't sold here.");

  const visitor = await consumeFixedWindowRateLimit({ bucket: "nft-listing", key: getClientAddress(req), limit: PER_VISITOR, windowMs: WINDOW_MS });
  if (visitor.limited) return refuse(429, "Too many requests. Try again in a few minutes.");
  const site = await consumeFixedWindowRateLimit({ bucket: "nft-listing-site", key: "all", limit: SITE_WIDE, windowMs: WINDOW_MS });
  if (site.limited) return refuse(429, "Too many requests. Try again in a few minutes.");

  const db = await getDb();
  const artwork = await findListedArtwork(db, id);
  if (!artwork) return refuse(404, "This artwork isn't sold here.");

  try {
    let resale = false;
    let marketOffer = false;
    if (typeof hash === "string") {
      const check = await checkTokenOperation(hash, artwork.tokenId);
      if (check.state === "pending") {
        // The latest block, for the progress view while the operation waits for one.
        return noStoreJson({ ok: true, state: "pending", head: await tzktHeadLevel().catch(() => null) });
      }
      if (check.state !== "confirmed") return noStoreJson({ ok: true, state: check.state });
      scheduleContractCheck(hash);
      forgetAfterOperation(artwork.tokenId, check.wallets);
      resale = check.resale;
      marketOffer = check.marketOffer;
    }
    let { doc, changed } = await refreshListedArtwork(db, artwork, { force: typeof hash === "string" });
    if (resale) {
      // A collector's listing was bought: the card's "Resale from X" follows at once.
      const fresh = await refreshResale(db, { doc, tokenId: artwork.tokenId });
      doc = fresh.doc;
      changed ||= fresh.changed;
    }
    if (marketOffer) {
      // An offer made on objkt was accepted: it leaves the artwork's offers at once. The background read settles a failure.
      const synced = await syncMarketOffers(db).catch(() => null);
      if (synced) after(() => keepMarketOfferAlerts(db, synced, new Date()));
      doc = (synced?.changed && (await db.collection("media").findOne({ _id: doc._id }))) || doc;
      changed ||= synced?.changed ?? false;
    }
    // The NFT page and every artwork's own page show the new numbers on their next visit.
    if (changed) revalidatePublicTree("/nft");
    if (typeof hash === "string") keepOffersOf(db, doc);
    const [item] = await toPublicNftItems(db, [doc]);
    const bought = typeof wallet === "string" ? ((await walletHoldings(wallet)).bought[String(artwork.tokenId)] ?? 0) : undefined;
    return noStoreJson({ ok: true, state: typeof hash === "string" ? "confirmed" : "read", item, bought });
  } catch (error) {
    if (error instanceof Error && /TzKT/.test(error.message)) {
      console.error("[nft-listing] TzKT", error.message);
      return refuse(502, "The chain can't be read right now. Try again shortly.");
    }
    throw error;
  }
}

export const POST = withRouteErrors(handlePost);
