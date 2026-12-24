import { noStoreJson } from "@/app/api/_lib/common";
import { readJsonObject } from "@/app/api/_lib/json-body";
import { getClientAddress } from "@/app/api/_lib/public-form-security";
import { revalidatePublicTree } from "@/app/api/_lib/revalidate";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { fromAnotherSite } from "@/lib/auth/same-site";
import { CART_LIMIT } from "@/lib/nft/cart";
import { getDb } from "@/lib/server/db";
import { isWalletAddress } from "@/lib/nft/tezos-contracts";
import { forgetAfterOperation, walletHoldings } from "@/lib/server/nft-activity";
import { findListedArtworks, refreshListedArtworks } from "@/lib/server/nft-cart";
import { mintingOpen } from "@/lib/server/nft-collection";
import { OPERATION_HASH } from "@/lib/server/nft-draft-chain";
import { checkTokensOperation } from "@/lib/server/nft-listing";
import { toPublicNftItems } from "@/lib/server/public-nfts";
import { consumeFixedWindowRateLimit } from "@/lib/server/request-guards";
import { tzktHeadLevel } from "@/lib/server/tzkt";
import { scheduleContractCheck } from "@/lib/server/watch/soon";

export const dynamic = "force-dynamic";

// The NFT page's cart asks here: at checkout, for its artworks as the chain holds them now (all read together);
// after the purchase, with the operation's hash, until TzKT shows every one of them bought (the browser asks
// again: nothing here waits). With `wallet`, also how many copies that wallet has bought of each (by token id: its
// limit per wallet counts them). Every fact comes from TzKT. Public, so same-site only and limited per visitor
// and for the whole site, like an artwork's own listing route.

const WINDOW_MS = 10 * 60_000;
const PER_VISITOR = 60;
const SITE_WIDE = 300;
const ID = /^[0-9a-f]{24}$/i;

const refuse = (status: number, error: string) => noStoreJson({ ok: false, error }, { status });

/** The artworks named: 1 to CART_LIMIT media ids, each once; null for anything else. */
function idsOf(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > CART_LIMIT) return null;
  if (!value.every((id): id is string => typeof id === "string" && ID.test(id))) return null;
  const ids = value.map((id) => id.toLowerCase());
  return new Set(ids).size === ids.length ? ids : null;
}

async function handlePost(req: Request) {
  if (fromAnotherSite(req)) return refuse(403, "Not allowed.");
  const body = await readJsonObject(req, 2048);
  if (!body) return refuse(400, "Send a JSON object.");
  const ids = idsOf(body.ids);
  if (!ids) return refuse(400, `Name 1 to ${CART_LIMIT} artworks.`);
  const hash = body.hash;
  if (hash !== undefined && (typeof hash !== "string" || !OPERATION_HASH.test(hash))) return refuse(400, "Invalid operation.");
  const wallet = body.wallet;
  if (wallet !== undefined && (typeof wallet !== "string" || !isWalletAddress(wallet))) return refuse(400, "Invalid wallet address.");
  // Nothing is sold on a site where minting isn't open (hussain.art while the contracts are on a test network).
  if (!mintingOpen()) return refuse(404, "These artworks aren't sold here.");

  const visitor = await consumeFixedWindowRateLimit({ bucket: "nft-cart", key: getClientAddress(req), limit: PER_VISITOR, windowMs: WINDOW_MS });
  if (visitor.limited) return refuse(429, "Too many requests. Try again in a few minutes.");
  const site = await consumeFixedWindowRateLimit({ bucket: "nft-cart-site", key: "all", limit: SITE_WIDE, windowMs: WINDOW_MS });
  if (site.limited) return refuse(429, "Too many requests. Try again in a few minutes.");

  const db = await getDb();
  const artworks = await findListedArtworks(db, ids);
  const found = new Set(artworks.map((artwork) => String(artwork.doc._id)));
  // No longer sold here (hidden, retired): the cart marks them, and checkout leaves them out.
  const missing = ids.filter((id) => !found.has(id));

  try {
    if (typeof hash === "string") {
      if (!artworks.length) return noStoreJson({ ok: true, state: "unrelated" });
      const check = await checkTokensOperation(hash, artworks.map((artwork) => artwork.tokenId));
      if (check.state === "pending") {
        // The latest block, for the progress view while the operation waits for one.
        return noStoreJson({ ok: true, state: "pending", head: await tzktHeadLevel().catch(() => null) });
      }
      if (check.state !== "confirmed") return noStoreJson({ ok: true, state: check.state });
      scheduleContractCheck(hash);
      for (const artwork of artworks) forgetAfterOperation(artwork.tokenId, check.wallets);
    }
    const { docs, changed } = await refreshListedArtworks(db, artworks, { force: typeof hash === "string" });
    // The NFT page and every artwork's own page show the new numbers on their next visit.
    if (changed) revalidatePublicTree("/nft");
    const items = await toPublicNftItems(db, docs);
    const bought = typeof wallet === "string" ? (await walletHoldings(wallet)).bought : undefined;
    return noStoreJson({ ok: true, state: typeof hash === "string" ? "confirmed" : "read", items, missing, bought });
  } catch (error) {
    if (error instanceof Error && /TzKT/.test(error.message)) {
      console.error("[nft-cart] TzKT", error.message);
      return refuse(502, "The chain can't be read right now. Try again shortly.");
    }
    throw error;
  }
}

export const POST = withRouteErrors(handlePost);
