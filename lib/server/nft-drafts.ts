import { ObjectId, type Db } from "mongodb";
import type { MediaCreateInput } from "@/app/api/media/create/_lib/parse-create";
import type { MintRecord } from "@/lib/nft/mint-fields";
import type { Registration } from "@/lib/nft/registration";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";

// One artwork on its way to being minted from the admin (`nft_drafts`). The id is the server's, so
// upload links and pinned files belong to it before any media item exists. States, in order:
// open (files uploading) → built (metadata pinned) → submitted (the wallet sent the registration)
// → registered (final on-chain) → saved (the media item exists). A registered draft is never deleted:
// its artwork exists on-chain, so the only way out is the save.

export type DraftState = "open" | "built" | "submitted" | "registered" | "saved";

export type OnchainRecord = {
  chain: "tezos";
  network: string;
  contract: string;
  tokenId: number;
  operationHash: string;
  metadataUri: string;
  registeredAt: string;
};

export type NftDraftDoc = {
  _id: ObjectId;
  state: DraftState;
  network: string;
  createdAt: Date;
  updatedAt: Date;
  title?: string;
  media?: MediaCreateInput;
  mint?: MintRecord;
  registration?: Registration;
  operationHash?: string | null;
  submittedAt?: Date | null;
  onchain?: OnchainRecord;
  mediaId?: string;
  /** The name the artwork's page will have (DL1): reserved when the metadata is built, which links to it. */
  slug?: string;
};

export const nftDrafts = (db: Db) => db.collection<NftDraftDoc>("nft_drafts");

const oid = (id: string) => (ObjectId.isValid(id) && /^[0-9a-f]{24}$/i.test(id) ? new ObjectId(id) : null);

export async function createDraft(db: Db): Promise<string> {
  const now = new Date();
  const _id = new ObjectId();
  await nftDrafts(db).insertOne({ _id, state: "open", network: TEZOS_CONTRACTS.network, createdAt: now, updatedAt: now });
  return String(_id);
}

export async function findDraft(db: Db, id: string) {
  const _id = oid(id);
  return _id ? nftDrafts(db).findOne({ _id, network: TEZOS_CONTRACTS.network }) : null;
}

/** Moves a draft on only from the states given, so two tabs can never both move it. */
export async function moveDraft(
  db: Db,
  id: ObjectId,
  from: DraftState[],
  set: Partial<Omit<NftDraftDoc, "_id" | "createdAt">>
) {
  const result = await nftDrafts(db).findOneAndUpdate(
    { _id: id, state: { $in: from } },
    { $set: { ...set, updatedAt: new Date() } },
    { returnDocument: "after" }
  );
  return result ?? null;
}

export type UnfinishedMint = {
  id: string;
  title: string;
  state: DraftState;
  metadataUri: string | null;
  operationHash: string | null;
  tokenId: number | null;
  updatedAt: string;
};

/** Drafts that reached the metadata step but have no media item yet: the Collections page lists them. */
export async function listUnfinishedMints(db: Db): Promise<UnfinishedMint[]> {
  const docs = await nftDrafts(db)
    .find({ network: TEZOS_CONTRACTS.network, state: { $in: ["built", "submitted", "registered"] } })
    .sort({ updatedAt: -1, _id: -1 })
    .limit(50)
    .toArray();
  return docs.map((doc) => ({
    id: String(doc._id),
    title: doc.title ?? "",
    state: doc.state,
    metadataUri: doc.mint?.metadataUri ?? null,
    operationHash: doc.onchain?.operationHash ?? doc.operationHash ?? null,
    tokenId: doc.onchain?.tokenId ?? null,
    updatedAt: doc.updatedAt.toISOString(),
  }));
}
