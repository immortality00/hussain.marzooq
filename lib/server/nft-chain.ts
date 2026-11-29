import { textToHex } from "@/lib/nft/ipfs-cid";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import {
  parseChainEdition,
  parseChainSale,
  parseMutez,
  type ChainEdition,
  type TokenChainState,
} from "@/lib/nft/token-state";
import { tzktBigMapValue, tzktCalls, tzktHeadLevel, tzktStorage, type TzktTransaction } from "./tzkt";

// The chain facts the admin acts on, read from TzKT. Tenderbake makes a block final once two
// blocks sit on top of it, so a registration counts only from then on.

export const FINAL_DEPTH = 2;

export async function readTokenState(tokenId: number): Promise<TokenChainState> {
  const key = String(tokenId);
  const [edition, sale, commercial, saleStorage] = await Promise.all([
    tzktBigMapValue(TEZOS_CONTRACTS.collection, "editions", key),
    tzktBigMapValue(TEZOS_CONTRACTS.sale, "sales", key),
    tzktBigMapValue(TEZOS_CONTRACTS.sale, "commercial_prices", key),
    tzktStorage(TEZOS_CONTRACTS.sale),
  ]);
  return {
    tokenId,
    edition: parseChainEdition(edition),
    sale: parseChainSale(sale),
    commercialPriceMutez: parseMutez(commercial),
    salesPaused: saleStorage?.paused === true,
    readAt: new Date().toISOString(),
  };
}

export type RegistrationCheck =
  | { state: "none" }
  | { state: "waiting"; hash: string }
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
  if ((await tzktHeadLevel()) < applied.level + FINAL_DEPTH) return { state: "waiting", hash: applied.hash };

  const tokenId = parseMutez(await tzktBigMapValue(TEZOS_CONTRACTS.collection, "uris", hex));
  if (tokenId === null) return { state: "waiting", hash: applied.hash };
  const edition = parseChainEdition(await tzktBigMapValue(TEZOS_CONTRACTS.collection, "editions", String(tokenId)));
  if (!edition) return { state: "waiting", hash: applied.hash };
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
