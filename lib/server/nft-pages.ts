import { createHash } from "node:crypto";
import { Binary, type Db, type ObjectId } from "mongodb";
import { publicNftFilter } from "./public-nfts";

// The page of an interactive artwork, kept by its folder's IPFS address and served unchanged at play.hussain.art
// (`nft_pages`). IPFS holds the artwork itself; Pinata's free plan stores a web page but doesn't show it.

type PageDoc = { _id: string; page: Binary; sha256: string; bytes: number; draftId: string; createdAt: Date };

const pages = (db: Db) => db.collection<PageDoc>("nft_pages");

/** Keeps a page. The same folder is the same page: only the mint it was last picked for changes. */
export async function keepPage(db: Db, input: { cid: string; page: Uint8Array; bytes: number; draftId: ObjectId }) {
  await pages(db).updateOne(
    { _id: input.cid },
    {
      $setOnInsert: {
        page: new Binary(input.page),
        sha256: createHash("sha256").update(input.page).digest("hex"),
        bytes: input.bytes,
        createdAt: new Date(),
      },
      $set: { draftId: String(input.draftId) },
    },
    { upsert: true }
  );
}

/** The size of a kept folder (its page and its cover), or null when the site doesn't have it. */
export async function keptFolderBytes(db: Db, cid: string): Promise<number | null> {
  const doc = await pages(db).findOne({ _id: cid }, { projection: { bytes: 1 } });
  return doc?.bytes ?? null;
}

// An address is worked out from the page itself, so what was read once never changes: this server keeps the last few.
const READ_MAX = 6;
const read = new Map<string, Promise<Uint8Array | null>>();

function pageAt(db: Db, cid: string): Promise<Uint8Array | null> {
  const known = read.get(cid);
  if (known) return known;
  const page = pages(db).findOne({ _id: cid }).then((doc) => (doc ? new Uint8Array(doc.page.value()) : null));
  read.set(cid, page);
  if (read.size > READ_MAX) read.delete(read.keys().next().value!);
  // Not there yet, or not readable now: asked again next time.
  void page.then((found) => found ?? read.delete(cid), () => read.delete(cid));
  return page;
}

/** The page of an artwork the site shows; null for any other address, a hidden or a retired artwork's included. */
export async function shownPage(db: Db, cid: string): Promise<Uint8Array | null> {
  const [shown, page] = await Promise.all([
    db.collection("media").findOne({ $and: [publicNftFilter(), { "mint.files.artifact.cid": cid }] }, { projection: { _id: 1 } }),
    pageAt(db, cid),
  ]);
  return shown ? page : null;
}

/** Lets go of the page of a mint that never happened. An artwork with the same one keeps it; another mint takes it over. */
export async function dropPagesOf(db: Db, draftId: ObjectId) {
  for (const { _id: cid } of await pages(db).find({ draftId: String(draftId) }).toArray()) {
    const using = { "mint.files.artifact.cid": cid };
    const [artwork, mint] = await Promise.all([
      db.collection("media").findOne(using, { projection: { _id: 1 } }),
      db.collection("nft_drafts").findOne({ $and: [using, { _id: { $ne: draftId } }] }, { projection: { _id: 1 } }),
    ]);
    if (mint) await pages(db).updateOne({ _id: cid }, { $set: { draftId: String(mint._id) } });
    else if (!artwork) await pages(db).deleteOne({ _id: cid });
  }
}
