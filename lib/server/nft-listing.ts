import { ObjectId, type Db, type Document } from "mongodb";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { readTokenState } from "./nft-chain";
import { chainChanged, chainUpdate } from "./nft-sync";
import { publicNftFilter } from "./public-nfts";
import { tzktGroupTransactions, tzktOfferToken } from "./tzkt";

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

export type OperationCheck =
  | { state: "pending" }
  | { state: "failed" }
  | { state: "unrelated" }
  /**
   * Applied; `wallets` are the addresses whose copies it changed (to forget what was kept of them). `resale`: it
   * bought a collector's listing on objkt's marketplace. `marketOffer`: it accepted an offer made there.
   */
  | { state: "confirmed"; wallets: string[]; resale: boolean; marketOffer: boolean };

const isTokenId = (raw: unknown): raw is string => typeof raw === "string" && /^\d{1,18}$/.test(raw);
const records = (value: unknown) =>
  (Array.isArray(value) ? value : []).filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === "object");
const text = (value: unknown) => (typeof value === "string" ? value : "");
const record = (value: unknown) => (value && typeof value === "object" ? (value as Record<string, unknown>) : {});

/** The token a purchase names: the collection's `buy` takes a record, the sale's `buy_commercial_rights` the token id alone. */
function tokenOf(value: unknown): number | null {
  const raw = value && typeof value === "object" ? (value as { token_id?: unknown }).token_id : value;
  return isTokenId(raw) ? Number(raw) : null;
}

/**
 * The wallets a collection call moves copies of this token for: a purchase's buyer and recipient, a send's holder and
 * recipients, a burn's holder.
 */
function movedBy(entrypoint: string, value: unknown, tokenId: number, sender: string): string[] {
  const id = String(tokenId);
  if (entrypoint === "buy") return tokenOf(value) === tokenId ? [sender, text(record(value).recipient)] : [];
  if (entrypoint === "transfer") {
    return records(value).flatMap((transfer) => {
      const touched = records(transfer.txs).filter((tx) => tx.token_id === id);
      return touched.length ? [text(transfer.from_), ...touched.map((tx) => text(tx.to_))] : [];
    });
  }
  if (entrypoint === "burn") return records(value).filter((action) => action.token_id === id).map((action) => text(action.from_));
  return [];
}

/** For testing: forget when artworks were last read. */
export function forgetListingReads() {
  lastRead.clear();
}

const OFFER_IDS = new Set(["withdraw", "accept", "accept_held", "decline", "return_expired"]);

/** The offer ids an offers-contract call names: one (withdraw, accept, accept_held) or a list (decline, return_expired). */
function offerIdsOf(entrypoint: string, value: unknown): number[] {
  if (!OFFER_IDS.has(entrypoint)) return [];
  const list = Array.isArray(value) ? value : [value];
  return list.filter(isTokenId).map(Number);
}

/**
 * The artworks an offers-contract call is about: `offer` and `set_royalty` name the token; the others name offers,
 * whose artwork TzKT still knows after the offer has ended (a removed key keeps its last value).
 */
async function offerTokens(entrypoint: string, value: unknown): Promise<number[]> {
  if (entrypoint === "offer" || entrypoint === "set_royalty") {
    const tokenId = tokenOf(value);
    return tokenId === null ? [] : [tokenId];
  }
  const tokens = await Promise.all(offerIdsOf(entrypoint, value).slice(0, 50).map((id) => tzktOfferToken(id)));
  return tokens.filter((id): id is number => id !== null);
}

/**
 * What TzKT shows of an operation a browser says bought (the collection's `buy`, the sale's `buy_commercial_rights`, or
 * a collector's listing, or accepted an offer, on objkt — the collection's transfer inside it names the token), sent or burned copies of these
 * artworks, or made, withdrew, returned or accepted an offer on them (the offers contract): not indexed yet, refused
 * (an operation group is all-or-nothing: anything in it not applied means nothing happened), not about every one of them (a cart's group buys each of its artworks), or applied.
 */
export async function checkTokensOperation(hash: string, tokenIds: number[]): Promise<OperationCheck> {
  const ids = new Set(tokenIds);
  const group = await tzktGroupTransactions(hash);
  if (!group.length) return { state: "pending" };
  const wallets = new Set<string>();
  const touched = new Set<number>();
  let resale = false;
  let marketOffer = false;
  for (const call of group) {
    if (call.target === TEZOS_CONTRACTS.objktMarketplace && call.entrypoint === "fulfill_ask") resale = true;
    if (call.target === TEZOS_CONTRACTS.objktMarketplace && call.entrypoint === "fulfill_offer") marketOffer = true;
    if (call.target === TEZOS_CONTRACTS.sale && call.entrypoint === "buy_commercial_rights") {
      const tokenId = tokenOf(call.value);
      if (tokenId === null || !ids.has(tokenId)) continue;
      touched.add(tokenId);
      wallets.add(call.sender);
    } else if (call.target === TEZOS_CONTRACTS.offers) {
      for (const tokenId of await offerTokens(call.entrypoint, call.value)) {
        if (!ids.has(tokenId)) continue;
        touched.add(tokenId);
        wallets.add(call.sender);
      }
    } else if (call.target === TEZOS_CONTRACTS.collection) {
      for (const tokenId of ids) {
        const moved = movedBy(call.entrypoint, call.value, tokenId, call.sender);
        if (moved.length) touched.add(tokenId);
        for (const wallet of moved) if (wallet) wallets.add(wallet);
      }
    }
  }
  // A purchase's own hand-over is a transfer from the collection: it holds no copies a collector would be shown.
  wallets.delete(TEZOS_CONTRACTS.collection);
  if (!ids.size || touched.size !== ids.size) return { state: "unrelated" };
  if (group.some((call) => call.status !== "applied")) return { state: "failed" };
  return { state: "confirmed", wallets: [...wallets], resale, marketOffer };
}

/** The same for one artwork: a purchase, a send or a burn from its window. */
export const checkTokenOperation = (hash: string, tokenId: number) => checkTokensOperation(hash, [tokenId]);

/** Whether this artwork was read from the chain here within READ_EVERY_MS. */
export const readRecently = (id: string) => Date.now() - (lastRead.get(id) ?? 0) < READ_EVERY_MS;

/** Notes that these artworks were just read from the chain. */
export function markRead(ids: string[]) {
  const now = Date.now();
  for (const id of ids) lastRead.set(id, now);
}
