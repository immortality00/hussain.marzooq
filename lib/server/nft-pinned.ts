import { ObjectId, type Db } from "mongodb";
import type { MintRecord } from "@/lib/nft/mint-fields";
import { MINT_FILE_KINDS } from "@/lib/nft/mint-fields";
import { nftDrafts } from "./nft-drafts";
import { deletePinataFile, labelPinataFile, listPinataFilesFor, type PinataFile } from "./pinata";

// Whose a pinned file is. Pinata keeps one record per file for the whole account: a file pinned again comes back as the
// first record, with the first mint's labels. The test site and hussain.art share the account and neither sees the other's
// mints, so a file is only ever deleted for the unfinished mint it is labelled with, and never once a token may hold it.

const MINTED = { minted: "yes" };
const isMinted = (file: PinataFile) => file.keyvalues.minted === "yes";
const UNFINISHED = ["open", "built", "submitted"];

/**
 * A file this mint is about to use, pinned by another mint before it: one of this site's that isn't minted hands it
 * over; any other (minted, another site's, one no longer known) may be a token's, so it is marked and stays for good.
 */
export async function takeOverPinned(db: Db, draftId: string, file: PinataFile): Promise<void> {
  if (file.keyvalues.draft === draftId || isMinted(file)) return;
  const owner = file.keyvalues.draft ?? "";
  const other = ObjectId.isValid(owner) ? await nftDrafts(db).findOne({ _id: new ObjectId(owner) }, { projection: { state: 1 } }) : null;
  await labelPinataFile(file.id, other && UNFINISHED.includes(other.state) ? { draft: draftId } : MINTED);
}

/** A mint the chain holds: its files are the token's, whatever happens to any mint that shares them. */
export async function markMinted(mint: MintRecord): Promise<void> {
  const ids = [...MINT_FILE_KINDS.map((kind) => mint.files[kind].id), mint.metadataId];
  const results = await Promise.allSettled([...new Set(ids)].map((id) => labelPinataFile(id, MINTED)));
  for (const result of results) {
    if (result.status === "rejected") console.error("[nft-pinned] could not mark a minted file", String(result.reason).slice(0, 200));
  }
}

/** Another mint of this site whose metadata names the file: signed and not confirmed yet, a token may already hold it. */
async function otherMintUsing(db: Db, draftId: string, fileId: string): Promise<string | null> {
  const fields = [...MINT_FILE_KINDS.map((kind) => `mint.files.${kind}.id`), "mint.metadataId"];
  const other = await nftDrafts(db).findOne(
    { $and: [{ _id: { $ne: new ObjectId(draftId) } }, { $or: fields.map((field) => ({ [field]: fileId })) }] },
    { projection: { _id: 1 } }
  );
  return other ? String(other._id) : null;
}

/** Deletes what is pinned for this mint alone, except `keep`; a file another mint uses becomes that one's. */
export async function deletePinnedFor(db: Db, draftId: string, keep: ReadonlySet<string> = new Set()): Promise<void> {
  const files = (await listPinataFilesFor(draftId)).filter((file) => !keep.has(file.id) && !isMinted(file));
  await Promise.allSettled(
    files.map(async (file) => {
      const other = await otherMintUsing(db, draftId, file.id);
      await (other ? labelPinataFile(file.id, { draft: other }) : deletePinataFile(file.id));
    })
  );
}
