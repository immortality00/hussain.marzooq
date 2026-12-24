import { textToHex } from "@/lib/nft/ipfs-cid";
import { FINAL_DEPTH, TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import {
  collectorCounts,
  parseChainEdition,
  parseChainSale,
  parseMutez,
  type ChainEdition,
  type TokenChainState,
} from "@/lib/nft/token-state";
import { newestFirst } from "@/lib/nft/offers";
import {
  tzktBigMapValue,
  tzktBigMapValues,
  tzktCalls,
  tzktHeadLevel,
  tzktOfferRoyalty,
  tzktOffersFor,
  tzktStorage,
  tzktTokenCounts,
  type TzktTransaction,
} from "./tzkt";

// The chain facts the site acts on and shows, read from TzKT. A registration counts only once final
// (FINAL_DEPTH, lib/nft/tezos-contracts.ts).

export { FINAL_DEPTH };

export async function readTokenState(tokenId: number): Promise<TokenChainState> {
  const key = String(tokenId);
  const [edition, sale, commercial, saleStorage, counts, offers, offersRoyalty] = await Promise.all([
    tzktBigMapValue(TEZOS_CONTRACTS.collection, "editions", key),
    tzktBigMapValue(TEZOS_CONTRACTS.sale, "sales", key),
    tzktBigMapValue(TEZOS_CONTRACTS.sale, "commercial_prices", key),
    tzktStorage(TEZOS_CONTRACTS.sale),
    tzktTokenCounts(TEZOS_CONTRACTS.collection, [key]),
    tzktOffersFor([tokenId]),
    tzktOfferRoyalty(tokenId),
  ]);
  const parsed = parseChainEdition(edition);
  return {
    tokenId,
    edition: parsed,
    sale: parseChainSale(sale),
    commercialPriceMutez: parseMutez(commercial),
    salesPaused: saleStorage?.paused === true,
    readAt: new Date().toISOString(),
    ...collectorCounts(parsed, counts.get(key) ?? { holders: 0, burned: 0 }),
    offers: newestFirst(offers.get(tokenId) ?? []),
    offersRoyalty,
  };
}

/**
 * Several tokens' chain state at once, by token id, in seven TzKT requests (one each 100 tokens): the background
 * sync and the cart's checkout. `saleStorage`, when given, is the sale contract's storage already read. A token
 * TzKT answers without its edition is left out: a registered token always has one, so that is a partial answer,
 * never a fact.
 */
export async function readTokenStates(
  tokenIds: number[],
  { saleStorage }: { saleStorage?: Record<string, unknown> | null } = {}
): Promise<Map<number, TokenChainState>> {
  const keys = [...new Set(tokenIds.map(String))];
  const out = new Map<number, TokenChainState>();
  if (!keys.length) return out;
  const [editions, sales, commercial, storage, counts, offers, royalties] = await Promise.all([
    tzktBigMapValues(TEZOS_CONTRACTS.collection, "editions", keys),
    tzktBigMapValues(TEZOS_CONTRACTS.sale, "sales", keys),
    tzktBigMapValues(TEZOS_CONTRACTS.sale, "commercial_prices", keys),
    saleStorage === undefined ? tzktStorage(TEZOS_CONTRACTS.sale) : saleStorage,
    tzktTokenCounts(TEZOS_CONTRACTS.collection, keys),
    tzktOffersFor(keys.map(Number)),
    tzktBigMapValues(TEZOS_CONTRACTS.offers, "royalties", keys),
  ]);
  const readAt = new Date().toISOString();
  for (const key of keys) {
    const edition = parseChainEdition(editions.get(key));
    if (!edition) continue;
    out.set(Number(key), {
      tokenId: Number(key),
      edition,
      sale: parseChainSale(sales.get(key)),
      commercialPriceMutez: parseMutez(commercial.get(key)),
      salesPaused: storage?.paused === true,
      readAt,
      ...collectorCounts(edition, counts.get(key) ?? { holders: 0, burned: 0 }),
      offers: newestFirst(offers.get(Number(key)) ?? []),
      offersRoyalty: parseMutez(royalties.get(key)),
    });
  }
  return out;
}

export type RegistrationCheck =
  | { state: "none" }
  /** Landed in `level`; the chain is at `head`: final once `head` is FINAL_DEPTH past it. */
  | { state: "waiting"; hash: string; level: number; head: number }
  | { state: "failed"; hash: string; errors: string[] }
  | { state: "final"; op: TzktTransaction; tokenId: number; edition: ChainEdition };

/** Finds the registration of a metadata link: links are registered once, ever, so there is at most one that applied. */
export async function findRegistration(metadataUri: string): Promise<RegistrationCheck> {
  const hex = textToHex(metadataUri);
  const calls = await tzktCalls({
    target: TEZOS_CONTRACTS.collection,
    entrypoint: "register",
    field: { path: "metadata_uri", value: hex },
  });
  const applied = calls.find((call) => call.status === "applied");
  if (!applied) {
    const failed = calls.find((call) => call.status === "failed" || call.status === "backtracked");
    return failed ? { state: "failed", hash: failed.hash, errors: failed.errors } : { state: "none" };
  }
  const head = await tzktHeadLevel();
  const waiting = { state: "waiting" as const, hash: applied.hash, level: applied.level, head };
  if (head < applied.level + FINAL_DEPTH) return waiting;

  const tokenId = parseMutez(await tzktBigMapValue(TEZOS_CONTRACTS.collection, "uris", hex));
  if (tokenId === null) return waiting;
  const edition = parseChainEdition(await tzktBigMapValue(TEZOS_CONTRACTS.collection, "editions", String(tokenId)));
  if (!edition) return waiting;
  return { state: "final", op: applied, tokenId, edition };
}

/** A history record call, checked to be this site's: applied, final, from the collection's admin, for this token. */
export async function findHistoryCall(hash: string, tokenId: number) {
  const [calls, storage, head] = await Promise.all([
    tzktCalls({ target: TEZOS_CONTRACTS.collection, entrypoint: "add_history", hash }),
    tzktStorage(TEZOS_CONTRACTS.collection),
    tzktHeadLevel(),
  ]);
  const call = calls.find((entry) => entry.status === "applied");
  if (!call) return calls.length ? ("failed" as const) : ("waiting" as const);
  if (head < call.level + FINAL_DEPTH) return "waiting" as const;
  const value = call.value && typeof call.value === "object" ? (call.value as Record<string, unknown>) : {};
  if (call.sender !== storage?.administrator || parseMutez(value.token_id) !== tokenId) return "foreign" as const;
  return { call, text: typeof value.text === "string" ? value.text : "", uri: typeof value.uri === "string" ? value.uri : null };
}
