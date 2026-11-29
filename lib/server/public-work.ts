import { cache } from "react";
import { ObjectId, type Db, type Document } from "mongodb";
import { getDb } from "@/lib/server/db";
import { buildFallback } from "@/lib/server/public-read";
import { disciplineWorksFilter, toPublicMediaItems, type PublicMediaItem } from "@/lib/server/media-serializers";
import { publicNftFilter, toPublicNftItems, type PublicNftItem } from "@/lib/server/public-nfts";
import { isObjectIdHex, isWorkNameParam } from "@/lib/media-slug";
import { workNameOf, workPath, type WorkDiscipline } from "@/lib/media-address";

// A work's own page (DL1): found by its name, by a name it had before a rename (that address
// forwards to the new one), or by its id while it has no name. Only works its listing shows: a
// hidden, scheduled, gated or gallery work, or a retired NFT, is not found.

export type WorkLookup<T> = { state: "found"; item: T } | { state: "moved"; path: string } | null;

type Found = { doc: Document } | { moved: string } | null;

async function findWork(db: Db, filter: Document, name: string, discipline: WorkDiscipline): Promise<Found> {
  if (!isWorkNameParam(name)) return null;
  const col = db.collection("media");
  const named = await col.findOne({ $and: [filter, { slug: name }] });
  if (named) return { doc: named };

  const renamed = await col.findOne({ $and: [filter, { previousSlugs: name }] }, { projection: { slug: 1 } });
  if (renamed) return { moved: workPath(discipline, workNameOf(renamed)) };

  if (!isObjectIdHex(name)) return null;
  const byId = await col.findOne({ $and: [filter, { _id: new ObjectId(name) }] });
  if (!byId) return null;
  const current = workNameOf(byId);
  return current === name ? { doc: byId } : { moved: workPath(discipline, current) };
}

async function lookUp<T>(
  discipline: WorkDiscipline,
  filter: Document,
  name: string,
  serialize: (db: Db, docs: Document[]) => Promise<T[]>
): Promise<WorkLookup<T>> {
  try {
    const db = await getDb();
    const found = await findWork(db, filter, name, discipline);
    if (!found) return null;
    if ("moved" in found) return { state: "moved", path: found.moved };
    const [item] = await serialize(db, [found.doc]);
    return item ? { state: "found", item } : null;
  } catch (error) {
    return buildFallback(error, null);
  }
}

/** A photo or a film by name; generateMetadata and the page share one read. */
export const getPublicWork = cache(
  (discipline: "photography" | "videography", name: string): Promise<WorkLookup<PublicMediaItem>> =>
    lookUp(discipline, disciplineWorksFilter(discipline), name, (db, docs) => toPublicMediaItems(db, docs))
);

export const getPublicNftWork = cache(
  (name: string): Promise<WorkLookup<PublicNftItem>> => lookUp("nft", publicNftFilter(), name, toPublicNftItems)
);
