import { beforeEach, describe, expect, test } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { memory, memoryDb, resetMemoryDb } from "@/test/support/memory-db";
import {
  nameUnnamedWorks,
  reserveDraftName,
  syncWorkName,
  workNameTakenMessage,
  workUsingName,
} from "@/lib/server/media-names";

const db = memoryDb as unknown as Db;
const EDITED = new Date("2026-11-01T10:00:00.000Z");

function work(title: string, extra: Record<string, unknown> = {}) {
  return { _id: new ObjectId(), title, type: "image", categories: ["photography"], updatedAt: EDITED, ...extra };
}

const docOf = (id: ObjectId) => memory.collections.media.find((doc) => (doc._id as ObjectId).equals(id))!;

beforeEach(() => {
  resetMemoryDb({ media: [], media_tags: [{ _id: new ObjectId(), slug: "shows" }], nft_drafts: [] });
  memory.unique = { media: ["slug"], nft_drafts: ["slug"] };
});

describe("naming a work", () => {
  test("names it by its title, and a repeated title by the next number", async () => {
    const first = work("Golden Hour");
    const second = work("Golden hour!");
    memory.collections.media.push(first, second);

    expect(await syncWorkName(db, first._id)).toBe("golden-hour");
    expect(await syncWorkName(db, second._id)).toBe("golden-hour-2");
  });

  test("never takes a tag's name, nor a page's", async () => {
    const shows = work("Shows");
    const videos = work("Videos", { type: "embed", categories: ["videography"] });
    memory.collections.media.push(shows, videos);

    expect(await syncWorkName(db, shows._id)).toBe("shows-2");
    expect(await syncWorkName(db, videos._id)).toBe("videos-2");
  });

  test("keeps its name while the title reads the same, and never touches updatedAt", async () => {
    const doc = work("Golden Hour", { slug: "golden-hour" });
    memory.collections.media.push(doc);
    docOf(doc._id).title = "Golden hour.";

    expect(await syncWorkName(db, doc._id)).toBe("golden-hour");
    expect(docOf(doc._id).updatedAt).toBe(EDITED);
    expect(docOf(doc._id).previousSlugs).toBeUndefined();
  });

  test("moves the name with a new title, keeping the old one, which no other work gets", async () => {
    const doc = work("Sunset", { slug: "golden-hour" });
    const later = work("Golden Hour");
    memory.collections.media.push(doc, later);

    expect(await syncWorkName(db, doc._id)).toBe("sunset");
    expect(docOf(doc._id).previousSlugs).toEqual(["golden-hour"]);
    expect(await syncWorkName(db, later._id)).toBe("golden-hour-2");
  });

  test("takes an old name back when the title goes back to it", async () => {
    const doc = work("Golden Hour", { slug: "sunset", previousSlugs: ["golden-hour"] });
    memory.collections.media.push(doc);

    expect(await syncWorkName(db, doc._id)).toBe("golden-hour");
    expect(docOf(doc._id).previousSlugs).toEqual(["sunset"]);
  });

  test("gives a minted artwork the name its metadata links to", async () => {
    const draftId = new ObjectId();
    memory.collections.nft_drafts.push({ _id: draftId, state: "registered", slug: "blue-hour" });
    const doc = work("Blue Hour", { categories: ["nft"] });
    memory.collections.media.push(doc);

    expect(await syncWorkName(db, doc._id, { reserved: "blue-hour", draftId })).toBe("blue-hour");
  });

  test("a name an artwork being minted reserved is taken for everyone else", async () => {
    memory.collections.nft_drafts.push({ _id: new ObjectId(), state: "built", slug: "blue-hour" });
    const doc = work("Blue Hour");
    memory.collections.media.push(doc);

    expect(await syncWorkName(db, doc._id)).toBe("blue-hour-2");
  });

  test("another save taking the name between the check and the write gets this work the next one", async () => {
    const doc = work("Dune");
    memory.collections.media.push(doc);
    let raced = false;
    const racing = {
      collection: (name: string) => {
        const col = memoryDb.collection(name);
        if (name !== "media") return col;
        return {
          ...col,
          updateOne: async (filter: Record<string, unknown>, update: { $set?: Record<string, unknown> }) => {
            if (!raced) {
              raced = true;
              memory.collections.media.push(work("Other dune", { slug: update.$set?.slug }));
            }
            return col.updateOne(filter, update);
          },
        };
      },
    } as unknown as Db;

    expect(await syncWorkName(racing, doc._id)).toBe("dune-2");
  });
});

describe("naming every work after a deploy", () => {
  test("names the unnamed ones oldest first, and leaves named ones and updatedAt alone", async () => {
    const newest = work("Show", { createdAt: new Date("2026-10-03") });
    const oldest = work("Show", { createdAt: new Date("2026-10-01") });
    const named = work("Dune", { slug: "dune", createdAt: new Date("2026-10-02") });
    const renamed = work("Old", { slug: "new", previousSlugs: ["show"], createdAt: new Date("2026-09-01") });
    memory.collections.media.push(newest, oldest, named, renamed);

    expect(await nameUnnamedWorks(db)).toBe(2);
    expect(docOf(oldest._id).slug).toBe("show-2");
    expect(docOf(newest._id).slug).toBe("show-3");
    expect(docOf(named._id).slug).toBe("dune");
    expect(docOf(oldest._id).updatedAt).toBe(EDITED);
    expect(await nameUnnamedWorks(db)).toBe(0);
  });
});

describe("an artwork being minted", () => {
  test("reserves a free name on its draft, and keeps it when its metadata is built again", async () => {
    const draftId = new ObjectId();
    memory.collections.nft_drafts.push({ _id: draftId, state: "open" });
    memory.collections.media.push(work("Blue Hour", { slug: "blue-hour" }));

    expect(await reserveDraftName(db, draftId, "Blue Hour", "artwork")).toBe("blue-hour-2");
    expect(await reserveDraftName(db, draftId, "Blue Hour", "artwork")).toBe("blue-hour-2");
    expect(memory.collections.nft_drafts[0].slug).toBe("blue-hour-2");
  });
});

describe("a tag that wants a work's name", () => {
  test("is told whose address it is, current or before a rename", async () => {
    memory.collections.media.push(work("Dune", { slug: "dune", previousSlugs: ["desert"] }));

    expect(await workUsingName(db, "dune")).toBe("Dune");
    expect(await workUsingName(db, "desert")).toBe("Dune");
    expect(await workUsingName(db, "free")).toBeNull();
    expect(workNameTakenMessage("dune", "Dune")).toBe("“dune” is already the address of a work: “Dune”.");
  });
});
