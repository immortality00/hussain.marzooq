import type { Db } from "mongodb";
import { asIsoDate } from "@/app/api/_lib/common";
import { earlierAfter, storedPhotoDetails, type PhotoDetails, type PhotoDetailValues } from "@/lib/photo-details";

// What Hussain's photos say about him (Media → Photo details), one document.

type DetailsDoc = PhotoDetailValues & Pick<PhotoDetails, "earlier"> & { _id: string; updatedAt: Date };

const DETAILS_ID = "photos";
const collection = (db: Db) => db.collection<DetailsDoc>("photo_details");

export async function readPhotoDetails(db: Db): Promise<PhotoDetails> {
  const doc = await collection(db).findOne({ _id: DETAILS_ID });
  return storedPhotoDetails(doc, asIsoDate(doc?.updatedAt));
}

/** Saves `next` over `current`, keeping what each field said before. */
export async function writePhotoDetails(db: Db, current: PhotoDetails, next: PhotoDetailValues): Promise<PhotoDetails> {
  await collection(db).updateOne(
    { _id: DETAILS_ID },
    { $set: { ...next, earlier: earlierAfter(current, next), updatedAt: new Date() } },
    { upsert: true }
  );
  return readPhotoDetails(db);
}
