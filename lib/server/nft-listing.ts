import { ObjectId, type Db, type Document } from "mongodb";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { readTokenState } from "./nft-chain";
import { chainChanged, chainUpdate } from "./nft-sync";
import { publicNftFilter } from "./public-nfts";
import { tzktGroupTransactions } from "./tzkt";

// A minted artwork as a collector's Buy panel needs it, fresh from the chain: before a purchase (has anything
// changed?) and after one (has TzKT got it?). Every fact comes from TzKT; a browser only names the artwork and,
// after a purchase, the operation to look up.

/** One artwork is read from TzKT at most this often per server instance, unless a purchase is being confirmed. */
export const READ_EVERY_MS = 10_000;
const lastRead = new Map<string, number>();

export type ListedArtwork = { doc: Document; tokenId: number };

/** A public NFT minted here, by its id; null for anything else (hidden, retired, sold elsewhere). */
export async function findListedArtwork(db: Db, id: string): Promise<ListedArtwork | null> {
  const doc = await db
    .collection("media")
    .findOne({ _id: new ObjectId(id), ...publicNftFilter(), "nft.onchain.contract": TEZOS_CONTRACTS.collection });
  const tokenId = doc?.nft?.onchain?.tokenId;
  return doc && typeof tokenId === "number" && Number.isSafeInteger(tokenId) && tokenId >= 0 ? { doc, tokenId } : null;
}

/**
 * Re-reads the artwork's token and keeps its facts. `changed` when anything a page shows moved (the pages are
 * then refreshed by the caller). Within READ_EVERY_MS of the last read here, the stored facts are used as they
 * are, unless `force` (a purchase being confirmed).
 */
export async function refreshListedArtwork(
  db: Db,
  artwork: ListedArtwork,
  { force = false }: { force?: boolean } = {}
): Promise<{ doc: Document; changed: boolean }> {
  const key = String(artwork.doc._id);
  if (!force && Date.now() - (lastRead.get(key) ?? 0) < READ_EVERY_MS) return { doc: artwork.doc, changed: false };
  const chain = await readTokenState(artwork.tokenId);
  lastRead.set(key, Date.now());
  // A registered token always has its edition: a read without one is a partial answer, never a fact.
  if (!chain.edition) return { doc: artwork.doc, changed: false };
  const update = chainUpdate(chain, new Date());
  if (!chainChanged(artwork.doc.nft, update)) return { doc: artwork.doc, changed: false };
  await db.collection("media").updateOne({ _id: artwork.doc._id }, { $set: update });
  return { doc: (await db.collection("media").findOne({ _id: artwork.doc._id })) ?? artwork.doc, changed: true };
}

export type PurchaseCheck = { state: "pending" } | { state: "failed" } | { state: "unrelated" } | { state: "confirmed" };

const PURCHASES = new Set(["buy", "buy_commercial_rights"]);

/** The token a purchase names: `buy` takes a record, `buy_commercial_rights` the token id alone. */
function tokenOf(value: unknown): number | null {
  const raw = value && typeof value === "object" ? (value as { token_id?: unknown }).token_id : value;
  return typeof raw === "string" && /^\d{1,18}$/.test(raw) ? Number(raw) : null;
}

/** For testing: forget when artworks were last read. */
export function forgetListingReads() {
  lastRead.clear();
}

/**
 * What TzKT shows of an operation a browser says bought this artwork: not indexed yet, refused (an operation
 * group is all-or-nothing: anything in it not applied means nothing was bought), not a purchase of this
 * artwork at all, or applied.
 */
export async function checkPurchase(hash: string, tokenId: number): Promise<PurchaseCheck> {
  const group = await tzktGroupTransactions(hash);
  if (!group.length) return { state: "pending" };
  const purchases = group.filter(
    (call) => call.target === TEZOS_CONTRACTS.sale && PURCHASES.has(call.entrypoint) && tokenOf(call.value) === tokenId
  );
  if (!purchases.length) return { state: "unrelated" };
  if (group.some((call) => call.status !== "applied")) return { state: "failed" };
  return { state: "confirmed" };
}
