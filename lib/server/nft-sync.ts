import { after } from "next/server";
import type { Db, Document } from "mongodb";
import { resaleSummary } from "@/lib/nft/history";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { chainFactsOf, nftFieldsFromChain, parseChainEdition, parseChainSale, parseMutez, type TokenChainState } from "@/lib/nft/token-state";
import { getDb } from "./db";
import { objktActiveListings } from "./objkt";
import { isBuildPhase } from "./public-read";
import { tzktBigMapValues, tzktOperationIndexed, tzktStorage, tzktTokenCounts } from "./tzkt";

// Every artwork minted here, kept in step with the chain. The site keeps each token's chain facts (its listing
// and that listing's pause, all sales paused, copies minted and burned, retired, owners) and pages work out what to show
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
      minted: state.edition?.minted ?? 0,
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
  const [editions, sales, commercial, counts, listings] = await Promise.all([
    tzktBigMapValues(TEZOS_CONTRACTS.collection, "editions", keys),
    tzktBigMapValues(TEZOS_CONTRACTS.sale, "sales", keys),
    tzktBigMapValues(TEZOS_CONTRACTS.sale, "commercial_prices", keys),
    tzktTokenCounts(TEZOS_CONTRACTS.collection, keys),
    // Collectors' resale listings, from objkt's indexer: unknown (null) when it can't be read, which keeps
    // what the site had rather than clearing it.
    objktActiveListings(keys).catch(() => null),
  ]);

  const readAt = new Date().toISOString();
  const now = options.now ?? new Date();
  let changed = 0;
  for (const doc of docs) {
    const tokenId = doc.nft.onchain.tokenId as number;
    const key = String(tokenId);
    const edition = parseChainEdition(editions.get(key));
    // A registered token always has its edition: a read without one is a partial answer, never a fact.
    if (!edition) continue;
    const state: TokenChainState = {
      tokenId,
      edition,
      sale: parseChainSale(sales.get(key)),
      commercialPriceMutez: parseMutez(commercial.get(key)),
      salesPaused: saleStorage?.paused === true,
      readAt,
      holders: counts.get(key)?.holders ?? 0,
      burned: counts.get(key)?.burned ?? 0,
    };
    const update = chainUpdate(state, now);
    const set: Record<string, unknown> = chainChanged(doc.nft, update) ? { ...update } : {};
    if (listings) {
      const resale = resaleSummary(listings.get(key));
      if (JSON.stringify(resale) !== JSON.stringify(doc.nft.resale ?? null)) set["nft.resale"] = resale;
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

async function runIfDue() {
  const now = Date.now();
  if (now - lastRun < RUN_EVERY_MS) return;
  lastRun = now;
  try {
    const { changed } = await syncMintedTokens(await getDb());
    if (changed) console.info(`[nft-sync] ${changed} minted artwork(s) updated from the chain`);
    reportedFailure = false;
  } catch (error) {
    if (!reportedFailure) console.error("[nft-sync] failed", error);
    reportedFailure = true;
  }
}

/**
 * Re-reads the chain after the response, at most every 5 minutes per server instance (an admin data check, an
 * NFT page render). It refreshes no page itself (only route handlers may): pages read the facts when they
 * next render, within their own 5 minutes.
 */
export function scheduleNftChainSync() {
  if (isBuildPhase() || process.env.NODE_ENV === "test" || Date.now() - lastRun < RUN_EVERY_MS) return;
  try {
    after(() => runIfDue());
  } catch {
    void runIfDue();
  }
}
