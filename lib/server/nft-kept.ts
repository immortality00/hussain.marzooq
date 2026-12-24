import type { Db } from "mongodb";
import type { HistoryRow } from "@/lib/nft/history";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import type { ContractsState } from "./nft-contracts-state";

// What the chain last said, kept in "nft_chain" so a page can show it at once and read the chain behind it (Hussain,
// NFT3i Gate 2: "the chain details are not instant"): each artwork's history, and the contracts with the wallets'
// balances for the Collections page. An artwork's listing, edition and offers are kept with its item (nft.chain.facts).
// Never a fact to act on: every purchase, offer and admin step reads the chain again first.

/** The newest rows kept of a history; its window reads the rest. */
const ROWS_KEPT = 30;

/** The artworks minted here, by their item. */
export const MINTED_HERE = { "nft.onchain.contract": TEZOS_CONTRACTS.collection, "nft.onchain.tokenId": { $type: "number" as const } };

type HistoryDoc = { _id: string; history: HistoryRow[]; checkedAt: Date };
export type KeptChain = { contracts: ContractsState; balances: Record<string, number> };
type ContractsDoc = { _id: string } & KeptChain;

const historyId = (tokenId: number) => `token:${TEZOS_CONTRACTS.collection}:${tokenId}`;
// By deployment: a new one never shows the old contracts.
const CONTRACTS_ID = `contracts:${TEZOS_CONTRACTS.tag}`;

const histories = (db: Db) => db.collection<HistoryDoc>("nft_chain");
const contractsRead = (db: Db) => db.collection<ContractsDoc>("nft_chain");

/** Keeps an artwork's history as just read; true when it differs from the one kept. */
export async function keepHistory(db: Db, tokenId: number, history: HistoryRow[], now: Date): Promise<boolean> {
  const rows = history.slice(0, ROWS_KEPT);
  const before = await histories(db).findOne({ _id: historyId(tokenId) });
  await histories(db).updateOne({ _id: historyId(tokenId) }, { $set: { history: rows, checkedAt: now } }, { upsert: true });
  return JSON.stringify(before?.history ?? null) !== JSON.stringify(rows);
}

export type KeptHistory = { history: HistoryRow[]; checkedAt: Date };

/** The histories kept for these artworks, by token id; one never read is missing. */
export async function readKeptHistories(db: Db, tokenIds: number[]): Promise<Map<number, KeptHistory>> {
  if (!tokenIds.length) return new Map();
  const byId = new Map(tokenIds.map((tokenId) => [historyId(tokenId), tokenId]));
  const docs = await histories(db).find({ _id: { $in: [...byId.keys()] } }).toArray();
  return new Map(docs.map((doc) => [byId.get(doc._id)!, { history: doc.history, checkedAt: doc.checkedAt }]));
}

const withoutTime = ({ contracts, balances }: KeptChain) => JSON.stringify([{ ...contracts, readAt: "" }, balances]);

/** Keeps the contracts and balances as just read; written only when something but the time changed. */
export async function keepContracts(db: Db, read: KeptChain): Promise<void> {
  const before = await contractsRead(db).findOne({ _id: CONTRACTS_ID });
  if (before && withoutTime(before) === withoutTime(read)) return;
  await contractsRead(db).updateOne({ _id: CONTRACTS_ID }, { $set: { contracts: read.contracts, balances: read.balances } }, { upsert: true });
}

export async function readKeptContracts(db: Db): Promise<KeptChain | null> {
  const doc = await contractsRead(db).findOne({ _id: CONTRACTS_ID });
  return doc ? { contracts: doc.contracts, balances: doc.balances } : null;
}
