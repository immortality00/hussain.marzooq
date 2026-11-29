import type { Db, Document, ObjectId } from "mongodb";
import { runAllLimited } from "../settle-limited";
import { isReservedName, nameFitsTitle, numberedName, RESERVED_NAMES, workKindOf, workNameBase, type WorkKind } from "../media-slug";

// Every work's name in its address (DL1), unique across works, tags and the names in use before a
// rename (those forward to the new address, so they are never given to another work). Relative
// imports only: the deploy-succeeded function bundles this file.

const NAME_FIELDS = { title: 1, type: 1, categories: 1, createdAt: 1, slug: 1, previousSlugs: 1 } as const;

type Except = { workId?: ObjectId | null; draftId?: ObjectId | null };

const isDuplicateKey = (error: unknown) => (error as { code?: unknown } | null)?.code === 11000;

const textList = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.length > 0) : [];

const currentName = (doc: Document): string | null => (typeof doc.slug === "string" && doc.slug ? doc.slug : null);

/** Taken by another work (now or before a rename), a tag, or an artwork being minted. */
export async function nameTaken(db: Db, name: string, except: Except = {}): Promise<boolean> {
  if (isReservedName(name)) return true;
  const [work, tag, draft] = await Promise.all([
    db.collection("media").findOne(
      { $or: [{ slug: name }, { previousSlugs: name }], ...(except.workId ? { _id: { $ne: except.workId } } : {}) },
      { projection: { _id: 1 } }
    ),
    db.collection("media_tags").findOne({ slug: name }, { projection: { _id: 1 } }),
    db.collection("nft_drafts").findOne(
      { slug: name, state: { $ne: "saved" }, ...(except.draftId ? { _id: { $ne: except.draftId } } : {}) },
      { projection: { _id: 1 } }
    ),
  ]);
  return Boolean(work || tag || draft);
}

async function freeName(db: Db, base: string, except: Except): Promise<string> {
  for (let n = 1; n <= 500; n += 1) {
    const candidate = numberedName(base, n);
    if (!(await nameTaken(db, candidate, except))) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

/**
 * Gives a work its name, or a new one when its title changed; the old name stays with it as a
 * previous one. `reserved` is the name a mint reserved for it (its token's metadata links to it).
 * Never touches `updatedAt`: an editor open on another device would report a change.
 */
export async function syncWorkName(
  db: Db,
  id: ObjectId,
  { reserved = null, draftId = null }: { reserved?: string | null; draftId?: ObjectId | null } = {}
): Promise<string | null> {
  const col = db.collection("media");
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const doc = await col.findOne({ _id: id }, { projection: NAME_FIELDS });
    if (!doc) return null;
    const title = typeof doc.title === "string" ? doc.title : "";
    const kind = workKindOf(doc);
    const current = currentName(doc);
    if (current && (reserved ? current === reserved : nameFitsTitle(current, title, kind))) return current;

    const except = { workId: id, draftId };
    const next =
      reserved && !(await nameTaken(db, reserved, except)) ? reserved : await freeName(db, workNameBase(title, kind), except);
    const before = textList(doc.previousSlugs);
    const previousSlugs = [...new Set(current ? [...before, current] : before)].filter((name) => name !== next);
    try {
      const written = await col.updateOne(
        { _id: id, slug: current },
        { $set: { slug: next, ...(current || before.length ? { previousSlugs } : {}) } }
      );
      if (written.matchedCount) return next;
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
    }
  }
  return null;
}

const createdTime = (doc: Document) => (doc.createdAt instanceof Date ? doc.createdAt.getTime() : 0);

/** Names every work that has none, oldest first, so the oldest of a repeated title keeps the plain name. */
export async function nameUnnamedWorks(db: Db): Promise<number> {
  const col = db.collection("media");
  const [works, tags, drafts] = await Promise.all([
    col.find({}).project(NAME_FIELDS).toArray(),
    db.collection("media_tags").find({}).project({ slug: 1 }).toArray(),
    db.collection("nft_drafts").find({ state: { $ne: "saved" } }).project({ slug: 1 }).toArray(),
  ]);
  const taken = new Set<string>(RESERVED_NAMES);
  for (const doc of works) [currentName(doc), ...textList(doc.previousSlugs)].forEach((name) => name && taken.add(name));
  for (const doc of [...tags, ...drafts]) if (typeof doc.slug === "string") taken.add(doc.slug);

  const unnamed = works
    .filter((doc) => !currentName(doc))
    .sort((a, b) => createdTime(a) - createdTime(b) || String(a._id).localeCompare(String(b._id)));
  const plan = unnamed.map((doc) => {
    const base = workNameBase(typeof doc.title === "string" ? doc.title : "", workKindOf(doc));
    let n = 1;
    while (taken.has(numberedName(base, n))) n += 1;
    const name = numberedName(base, n);
    taken.add(name);
    return { id: doc._id as ObjectId, name };
  });

  let named = 0;
  await runAllLimited(plan, 3, async ({ id, name }) => {
    try {
      const written = await col.updateOne({ _id: id, slug: null }, { $set: { slug: name } });
      if (written.matchedCount) named += 1;
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      // Another save took the name meanwhile: this work gets the next free one.
      if (await syncWorkName(db, id)) named += 1;
    }
  });
  return named;
}

/** Reserves the name an artwork being minted will take, so its metadata can link to its page. */
export async function reserveDraftName(db: Db, draftId: ObjectId, title: string, kind: WorkKind): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const name = await freeName(db, workNameBase(title, kind), { draftId });
    try {
      await db.collection("nft_drafts").updateOne({ _id: draftId }, { $set: { slug: name } });
      return name;
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
    }
  }
  throw new Error("No free name for this artwork.");
}

/** The title of the work (or artwork being minted) whose address a name is, for a tag that can't take it. */
export async function workUsingName(db: Db, name: string): Promise<string | null> {
  const work = await db
    .collection("media")
    .findOne({ $or: [{ slug: name }, { previousSlugs: name }] }, { projection: { title: 1 } });
  const holder =
    work ?? (await db.collection("nft_drafts").findOne({ slug: name, state: { $ne: "saved" } }, { projection: { title: 1 } }));
  if (!holder) return null;
  return typeof holder.title === "string" && holder.title.trim() ? holder.title.trim() : name;
}

/** A tag can't take a work's address: works and tags share the names under /photography and /videography. */
export function workNameTakenMessage(name: string, title: string): string {
  return `“${name}” is already the address of a work: “${title}”.`;
}
