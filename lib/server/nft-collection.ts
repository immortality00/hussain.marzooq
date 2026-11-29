import type { Db } from "mongodb";
import { asIsoDate } from "@/app/api/_lib/common";
import {
  EMPTY_COLLECTION_SETTINGS,
  type CollectionSettings,
  type StoredCollectionSettings,
} from "@/lib/nft/collection-settings";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";

// The collection's settings, one document per chain and network (`nft_collections`).

type SettingsDoc = StoredCollectionSettings & { _id: string; updatedAt: Date };

export const COLLECTION_ID = `tezos:${TEZOS_CONTRACTS.network}`;

const collection = (db: Db) => db.collection<SettingsDoc>("nft_collections");

const mutezOrNull = (value: unknown) =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null;

export async function readCollectionSettings(db: Db): Promise<CollectionSettings> {
  const doc = await collection(db).findOne({ _id: COLLECTION_ID });
  if (!doc) return EMPTY_COLLECTION_SETTINGS;
  return {
    royaltyPercent: typeof doc.royaltyPercent === "number" ? doc.royaltyPercent : EMPTY_COLLECTION_SETTINGS.royaltyPercent,
    minimumPriceMutez: mutezOrNull(doc.minimumPriceMutez),
    absoluteMinimumMutez: mutezOrNull(doc.absoluteMinimumMutez),
    commercialMinimumMutez: mutezOrNull(doc.commercialMinimumMutez),
    updatedAt: asIsoDate(doc.updatedAt),
  };
}

export async function writeCollectionSettings(db: Db, settings: StoredCollectionSettings) {
  await collection(db).updateOne(
    { _id: COLLECTION_ID },
    { $set: { ...settings, updatedAt: new Date() } },
    { upsert: true }
  );
  return readCollectionSettings(db);
}

/**
 * Minting is open on mainnet, or where NFT_TEST_MINTING=1 (the test setup: dev:test, the e2e server).
 * On hussain.art it stays closed while the contracts are on a test network.
 */
export const mintingOpen = () => TEZOS_CONTRACTS.network === "mainnet" || process.env.NFT_TEST_MINTING === "1";
