import { after } from "next/server";
import type { Db, Document } from "mongodb";
import { resaleSummary } from "@/lib/nft/history";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { chainFactsOf, nftFieldsFromChain, type TokenChainState } from "@/lib/nft/token-state";
import { getDb } from "./db";
import { objktActiveListings } from "./objkt";
import { correctListings } from "./nft-resale";
import { isBuildPhase } from "./public-read";
import { readTokenState, readTokenStates } from "./nft-chain";
import { tzktOperationIndexed, tzktStorage, tzktTokenWords } from "./tzkt";
import { revalidateNftHistory, revalidatePublicTree } from "@/app/api/_lib/revalidate";
import { chainOffersOn, keepOfferAlerts } from "./alerts/offers";
import { keepMarketOfferAlerts } from "./alerts/market-offers";
import { syncMarketOffers } from "./nft-market-sync";
import { refreshKeptHistories } from "./nft-history-refresh";

// Every artwork minted here, kept in step with the chain. The site keeps each token's chain facts (its listing
// and that listing's pause, all sales paused, copies sold, closed, retired, collectors and their burns) and pages work out what to show
// from them when they render. They change on-chain four ways: the admin's own actions (each re-reads its token),
// pausing or resuming all sales (re-reads every token, then refreshes the NFT page), a purchase on the NFT page
// (its token is re-read once TzKT shows it: lib/server/nft-listing.ts), and anything done outside the site,
// such as a purchase made straight on the contract (re-read in the background, at most every 5 minutes).

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** What the site keeps of a token's chain state: the facts, and the fields lists and older pages read. */
export function chainUpdate(state: TokenChainState, now: Date) {
  const fields = nftFieldsFromChain(state, now);
  return {
    "nft.status": fields.status,
    "nft.price": fields.price,
    "nft.editionsTotal": fields.editionsTotal,
    "nft.editionsRemaining": fields.editionsRemaining,
    "nft.openUntil": fields.openUntil,
    "nft.chain": {
      state: fields.state,
      retired: state.edition?.retired ?? false,
      closed: state.edition?.closed ?? false,
      sold: state.edition?.sold ?? 0,
      commercial: state.edition?.commercial ?? false,
      holders: state.holders ?? null,
      // Kept only once a copy is burned, so tokens with none keep their stored facts unchanged.
      ...(state.burned ? { burned: state.burned } : {}),
      facts: chainFactsOf(state),
      readAt: state.readAt,
    },
  };
}

export type ChainUpdate = ReturnType<typeof chainUpdate>;

/** Whether anything a page shows would change; the time of the read alone doesn't count. */
export function chainChanged(before: Document | undefined, update: ChainUpdate): boolean {
  const nft = (before ?? {}) as Record<string, unknown>;
  const oldChain = nft.chain && typeof nft.chain === "object" ? { ...(nft.chain as Record<string, unknown>) } : {};
  delete oldChain.readAt;
  const newChain: Record<string, unknown> = { ...update["nft.chain"] };
  delete newChain.readAt;
  const old = [nft.status, nft.price ?? null, nft.editionsTotal ?? null, nft.editionsRemaining ?? null, nft.openUntil ?? null, oldChain];
  const next = [update["nft.status"], update["nft.price"], update["nft.editionsTotal"], update["nft.editionsRemaining"], update["nft.openUntil"], newChain];
  return JSON.stringify(old) !== JSON.stringify(next);
}

/**
 * Reads one artwork's token from the chain and keeps the site's copy of it in step. A partial answer (no edition) is
 * never a fact: nothing is written then.
 */
export async function keepTokenState(db: Db, doc: Document, tokenId: number) {
  const chain = await readTokenState(tokenId);
  if (!chain.edition) return { chain, changed: false };
  const update = chainUpdate(chain, new Date());
  await db.collection("media").updateOne({ _id: doc._id }, { $set: update });
  return { chain, changed: chainChanged(doc.nft, update) };
}

/**
 * The mint record holds what the token really says. One from before 2027-01-01 holds only what the site had typed, while
 * the mint had put Hussain's statement in front of the description: read once from the chain, then right for good (a
 * token's words never change). Never fails the read it goes with.
 */
export async function keepTokenWords(db: Db, doc: Document, tokenId: number): Promise<void> {
  if (!doc.mint || Array.isArray(doc.mint.tags)) return;
  try {
    const words = await tzktTokenWords(TEZOS_CONTRACTS.collection, tokenId);
    if (!words) return;
    await db
      .collection("media")
      .updateOne({ _id: doc._id }, { $set: { "mint.name": words.name, "mint.description": words.description, "mint.tags": words.tags } });
  } catch (error) {
    console.error("[nft-sync] a token's words could not be read", error instanceof Error ? error.message : error);
  }
}

/** TzKT indexes a block a few seconds after the node has it: wait until it shows this operation (at most ~20 s). */
export async function waitForIndexed(hash: string, tries = 14, gapMs = 1500): Promise<boolean> {
  for (let attempt = 0; attempt < tries; attempt += 1) {
    if (await tzktOperationIndexed(hash)) return true;
    await pause(gapMs);
  }
  return false;
}

const MINTED_HERE = { "nft.onchain.contract": TEZOS_CONTRACTS.collection, "nft.onchain.tokenId": { $type: "number" } };

export type SyncResult = { checked: number; changed: number };

/**
 * Reads every minted artwork's token (four TzKT requests in all) and keeps each item in step. With
 * `expectSalesPaused`, it first waits (up to ~12 s) for TzKT to show the pause or resume just sent.
 */
export async function syncMintedTokens(db: Db, options: { now?: Date; expectSalesPaused?: boolean } = {}): Promise<SyncResult> {
  const docs = await db.collection("media").find(MINTED_HERE).project({ nft: 1 }).toArray();
  if (!docs.length) return { checked: 0, changed: 0 };

  let saleStorage = await tzktStorage(TEZOS_CONTRACTS.sale);
  for (let tries = 0; options.expectSalesPaused !== undefined && (saleStorage?.paused === true) !== options.expectSalesPaused && tries < 6; tries += 1) {
    await pause(2000);
    saleStorage = await tzktStorage(TEZOS_CONTRACTS.sale);
  }
  const keys = [...new Set(docs.map((doc) => String(doc.nft.onchain.tokenId)))];
  const [states, listings] = await Promise.all([
    readTokenStates(keys.map(Number), { saleStorage }),
    // Collectors' resale listings, from objkt's indexer checked against the marketplace's own record (correctListings):
    // unknown (null) when objkt can't be read, which keeps what the site had rather than clearing it.
    objktActiveListings(keys).then(correctListings).catch(() => null),
  ]);

  const now = options.now ?? new Date();
  let changed = 0;
  for (const doc of docs) {
    const tokenId = doc.nft.onchain.tokenId as number;
    const key = String(tokenId);
    // Left out when TzKT answered without its edition: a partial answer is never a fact.
    const state = states.get(tokenId);
    if (!state) continue;
    const update = chainUpdate(state, now);
    const set: Record<string, unknown> = chainChanged(doc.nft, update) ? { ...update } : {};
    if (listings) {
      const resale = resaleSummary(listings.get(key));
      if (JSON.stringify(resale) !== JSON.stringify(doc.nft.resale ?? null)) {
        set["nft.resale"] = resale;
        // New listings are a newer read of the artwork, for the page that keeps the copy read last (newerItem).
        if (!set["nft.chain"] && doc.nft.chain && typeof doc.nft.chain === "object") set["nft.chain.readAt"] = state.readAt;
      }
    }
    if (!Object.keys(set).length) continue;
    const written = await db.collection("media").updateOne({ _id: doc._id }, { $set: set });
    changed += written.modifiedCount;
  }
  return { checked: docs.length, changed };
}

const RUN_EVERY_MS = 5 * 60_000;
let lastRun = 0;
let reportedFailure = false;

/**
 * Re-reads the chain when 5 minutes have passed on this server instance, and refreshes the NFT pages when anything
 * changed (they are cached for a day): a purchase made straight on the contracts shows within minutes. Only from a
 * route handler or its after() — the watch, every 2 minutes, and the admin data check; never a page build.
 */
export async function syncNftChainIfDue() {
  const now = Date.now();
  if (now - lastRun < RUN_EVERY_MS) return;
  lastRun = now;
  try {
    const db = await getDb();
    const { changed } = await syncMintedTokens(db);
    if (changed) {
      console.info(`[nft-sync] ${changed} minted artwork(s) updated from the chain`);
      refreshPages(() => revalidatePublicTree("/nft"));
    }
    // Offers collectors made on objkt; TzKT answering them late never holds back the rest.
    const market = await syncMarketOffers(db).catch((error: unknown) => {
      console.error("[nft-sync] objkt's offers", error instanceof Error ? error.message : error);
      return null;
    });
    if (market?.changed) refreshPages(() => revalidatePublicTree("/nft"));
    if (market) await keepMarketOfferAlerts(db, market, new Date());
    const readAt = new Date();
    await keepOfferAlerts(db, await chainOffersOn(db), new Date(), { readAt });
    if (await refreshKeptHistories(db)) refreshPages(revalidateNftHistory);
    reportedFailure = false;
  } catch (error) {
    if (!reportedFailure) console.error("[nft-sync] failed", error);
    reportedFailure = true;
  }
}

function refreshPages(refresh: () => void) {
  try {
    refresh();
  } catch (error) {
    console.error("[nft-sync] pages not refreshed", error);
  }
}

/** Re-reads the chain after the response of an admin request, at most every 5 minutes per server instance. */
export function scheduleNftChainSync() {
  if (isBuildPhase() || process.env.NODE_ENV === "test" || Date.now() - lastRun < RUN_EVERY_MS) return;
  try {
    after(() => syncNftChainIfDue());
  } catch {
    void syncNftChainIfDue();
  }
}
