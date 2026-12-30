import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ObjectId } from "mongodb";
import { memory, memoryDb, resetMemoryDb } from "@/test/support/memory-db";
import { folderCidOf } from "@/lib/nft/ipfs-folder";
import { rawCidOf } from "@/lib/nft/ipfs-cid";

// A Pinata account as it is (tried 2026-12-30): one record per content for everyone who uses the account, a repeated upload
// answered with the first record and its first labels, labels that can be changed.
type Rec = { id: string; cid: string; name: string; size: number; mimeType: string; keyvalues: Record<string, string> };
const { account } = vi.hoisted(() => ({ account: { records: [] as Rec[], wrongAddress: false } }));

vi.mock("@/lib/auth/admin", () => ({ requireAdminOr401: async () => null }));
vi.mock("@/lib/server/db", async () => ({ getDb: async () => (await import("@/test/support/memory-db")).memoryDb }));
vi.mock("@/lib/server/request-guards", () => ({ consumeFixedWindowRateLimit: async () => ({ limited: false, count: 1, resetAt: "" }) }));
vi.mock("@/lib/server/upload-ledger", () => ({ discardPendingUpload: async () => "deleted" }));
vi.mock("@/lib/server/pinata", () => {
  const uuid = (n: number) => `${String(n).padStart(8, "0")}-1111-4111-8111-111111111111`;
  const pin = (record: Omit<Rec, "id">) => {
    const kept = account.records.find((one) => one.cid === record.cid);
    if (kept) return kept;
    const added = { ...record, id: uuid(account.records.length + 1) };
    account.records.push(added);
    return added;
  };
  return {
    pinataReady: () => true,
    pinFolder: async (input: { name: string; files: File[]; keyvalues: Record<string, string> }) => {
      const files = await Promise.all(input.files.map(async (file) => ({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) })));
      const cid = account.wrongAddress ? "bafybeiaz5ge24qwbtl5c24l6sg2dw2uk32hyziwzrixqtg3vnk6fvyph7q" : await folderCidOf(files);
      return pin({ cid, name: input.name, size: 1, mimeType: "directory", keyvalues: input.keyvalues });
    },
    pinText: async (input: { name: string; text: string; mimeType: string; keyvalues: Record<string, string> }) =>
      pin({ cid: await rawCidOf(input.text), name: input.name, size: input.text.length, mimeType: input.mimeType, keyvalues: input.keyvalues }),
    getPinataFile: async (id: string) => {
      const file = account.records.find((one) => one.id === id);
      if (!file) throw new Error("Pinata answered 404: not found");
      return file;
    },
    labelPinataFile: async (id: string, labels: Record<string, string>) => {
      const file = account.records.find((one) => one.id === id)!;
      file.keyvalues = { ...file.keyvalues, ...labels };
    },
    listPinataFilesFor: async (draftId: string) => account.records.filter((one) => one.keyvalues.draft === draftId),
    deletePinataFile: async (id: string) => {
      account.records = account.records.filter((one) => one.id !== id);
    },
    // A picture's smaller version, as the browser pins it.
    pinPicture: (cid: string, draft: string, kind: string) => pin({ cid, name: `${kind}.jpg`, size: 900, mimeType: "image/jpeg", keyvalues: { draft, kind } }),
  };
});

import { POST as pinArtwork } from "@/app/api/admin/nft/folder/route";
import { POST as buildMetadata } from "@/app/api/admin/nft/metadata/route";
import * as pinata from "@/lib/server/pinata";
import { discardDraft } from "@/lib/server/nft-draft-finish";
import type { NftDraftDoc } from "@/lib/server/nft-drafts";
import { shownPage } from "@/lib/server/nft-pages";
import { markMinted } from "@/lib/server/nft-pinned";

vi.mock("@/lib/server/nft-chain", () => ({ findRegistration: async () => ({ state: "none" }) }));

const pinPicture = (pinata as unknown as { pinPicture: (cid: string, draft: string, kind: string) => Rec }).pinPicture;
const PAGE = "<!doctype html>\n<title>Dancer</title><script>1</script>";
const COVER = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const SMALL = { display: "bafkreicnu2aqjkoglrlrd65giwo4l64pdajxffk6jtq2vb7yaiopc3yu7m", thumbnail: "bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku" };
const SETTINGS = { _id: "tezos:shadownet", royaltyPercent: 10, minimumPriceMutez: 5_000_000, absoluteMinimumMutez: 2_000_000, commercialMinimumMutez: 20_000_000, updatedAt: new Date() };

const draftDoc = (_id: ObjectId, over = {}) => ({ _id, state: "open", network: "shadownet", createdAt: new Date(), updatedAt: new Date(), ...over });
const drafts = () => memory.collections.nft_drafts as unknown as NftDraftDoc[];
const draftOf = (id: ObjectId) => drafts().find((one) => String(one._id) === String(id))!;
/** A site's own database; the Pinata account stays the same. */
const site = (...ids: ObjectId[]) => resetMemoryDb({ nft_collections: [{ ...SETTINGS }], nft_drafts: ids.map((id) => draftDoc(id)), people_profiles: [], media: [], nft_pages: [] });

function folderForm(id: ObjectId | string, over: { page?: BlobPart; cover?: BlobPart; coverName?: string } = {}) {
  const form = new FormData();
  form.append("draftId", String(id));
  form.append("page", new File([over.page ?? PAGE], "index.html", { type: "text/html" }));
  form.append("cover", new File([over.cover ?? COVER], over.coverName ?? "cover.jpg", { type: "image/jpeg" }));
  return form;
}
const send = (body: BodyInit, headers?: Record<string, string>) => pinArtwork(new Request("http://localhost/api", { method: "POST", body, headers }));

/** The mint up to the wallet: the folder, the two smaller versions, the metadata. */
async function mintTo(id: ObjectId) {
  const pinned = (await (await send(folderForm(id))).json()) as { id: string; cid: string };
  const small = (kind: "display" | "thumbnail") => ({ id: pinPicture(SMALL[kind], String(id), kind).id, width: 350, height: 350, size: 900 });
  const res = await buildMetadata(
    new Request("http://localhost/api", {
      method: "POST",
      body: JSON.stringify({
        draftId: String(id),
        files: { artifact: { id: pinned.id, folder: true }, display: small("display"), thumbnail: small("thumbnail") },
        edition: { type: "limited", total: 3 },
        choices: { royalty: "10", showPeople: false, free: false, commercial: false },
        media: { title: "Dancer", description: "", categories: ["nft"], tags: [], peopleIds: [], isPublic: true, type: "image", resourceType: "image", publicId: "hm_visuals/media/nfts/dancer", secureUrl: "https://res.cloudinary.com/demo/image/upload/v1/hm_visuals/media/nfts/dancer.jpg" },
      }),
    })
  );
  return { status: res.status, cid: pinned.cid, body: await res.json() };
}
const pinnedCids = () => account.records.map((one) => one.cid);

beforeEach(() => {
  vi.stubEnv("NFT_TEST_MINTING", "1");
  vi.stubEnv("CLOUDINARY_CLOUD_NAME", "demo");
  Object.assign(account, { records: [], wrongAddress: false });
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/admin/nft/folder", () => {
  const DRAFT = new ObjectId();
  beforeEach(() => site(DRAFT));

  test("pins the page and its cover, and keeps the page byte for byte", async () => {
    const res = await send(folderForm(DRAFT));
    expect(res.status).toBe(200);
    const { cid } = (await res.json()) as { cid: string };
    expect(cid).toBe(await folderCidOf([{ name: "index.html", bytes: new TextEncoder().encode(PAGE) }, { name: "cover.jpg", bytes: COVER }]));
    const kept = memory.collections.nft_pages![0] as { _id: string; page: { value(): Uint8Array }; bytes: number };
    expect([kept._id, new TextDecoder().decode(kept.page.value()), kept.bytes]).toEqual([cid, PAGE, PAGE.length + COVER.length]);
  });

  test.each<[string, () => BodyInit, number]>([
    ["no form", () => "{}", 400],
    ["no mint", () => folderForm("x"), 400],
    ["an unknown mint", () => folderForm(new ObjectId()), 404],
    ["a page that isn't one", () => folderForm(DRAFT, { page: "alert(1)" }), 400],
    ["a page that isn't text", () => folderForm(DRAFT, { page: Uint8Array.from([0xff, 0xfe, 0x00]) }), 400],
    ["a cover that isn't a picture", () => folderForm(DRAFT, { cover: "<svg>" }), 400],
    ["a cover by another name", () => folderForm(DRAFT, { coverName: "../cover.jpg" }), 400],
    ["a cover named after an object's own words", () => folderForm(DRAFT, { coverName: "constructor" }), 400],
    ["more than 4 MB", () => folderForm(DRAFT, { page: PAGE + "x".repeat(4 * 1024 * 1024) }), 413],
  ])("refuses %s", async (_name, body, status) => {
    expect((await send(body())).status).toBe(status);
    expect([account.records, memory.collections.nft_pages]).toEqual([[], []]);
  });

  test("stops when Pinata's address isn't the one worked out here", async () => {
    account.wrongAddress = true;
    expect((await send(folderForm(DRAFT))).status).toBe(502);
    expect(memory.collections.nft_pages).toEqual([]);
  });

  test("a mint past its uploads takes no more files", async () => {
    drafts()[0]!.state = "submitted";
    expect((await send(folderForm(DRAFT))).status).toBe(409);
  });
});

describe("an interactive artwork's metadata", () => {
  test("names the folder as objkt expects it: its type and size, no pixel size", async () => {
    const DRAFT = new ObjectId();
    site(DRAFT);
    const { status, cid } = await mintTo(DRAFT);
    expect(status).toBe(200);
    expect(draftOf(DRAFT).mint?.files.artifact).toEqual({ id: expect.any(String), cid, mimeType: "application/x-directory", size: PAGE.length + COVER.length, width: null, height: null, name: "artifact" });
  });
});

describe("the same files minted twice", () => {
  const [FIRST, SECOND] = [new ObjectId(), new ObjectId()];

  test("a second mint is accepted, and giving it up leaves the minted artwork's files alone", async () => {
    site(FIRST, SECOND);
    const { cid } = await mintTo(FIRST);
    await markMinted(draftOf(FIRST).mint!);
    draftOf(FIRST).state = "saved";
    const first = pinnedCids();

    expect((await mintTo(SECOND)).status).toBe(200);
    await discardDraft(memoryDb as never, draftOf(SECOND), true);
    expect(pinnedCids()).toEqual(first);
    expect((memory.collections.nft_pages as { _id: string }[]).map((page) => page._id)).toEqual([cid]);
  });

  test("on the other site: its files stay when either gives up, since neither can see the other's mints", async () => {
    site(FIRST);
    await mintTo(FIRST);
    const test = memory.collections;

    site(SECOND);
    expect((await mintTo(SECOND)).status).toBe(200);
    const live = memory.collections;
    const all = pinnedCids();

    memory.collections = test;
    await discardDraft(memoryDb as never, draftOf(FIRST), true);
    const metadataOfFirst = all.filter((cid) => !pinnedCids().includes(cid));
    expect(metadataOfFirst).toHaveLength(1);

    memory.collections = live;
    const used = draftOf(SECOND).mint!.files;
    for (const kind of ["artifact", "display", "thumbnail"] as const) expect(pinnedCids()).toContain(used[kind].cid);
  });

  test("a mint signed but not confirmed yet keeps its files when the second is given up", async () => {
    site(FIRST, SECOND);
    await mintTo(FIRST);
    draftOf(FIRST).state = "submitted";
    const first = [...Object.values(draftOf(FIRST).mint!.files).map((file) => file.id), draftOf(FIRST).mint!.metadataId];
    await mintTo(SECOND);
    await discardDraft(memoryDb as never, draftOf(SECOND), true);
    // All but the licence, which every mint shares.
    const mints = account.records.filter((one) => one.keyvalues.draft);
    expect(mints.map((one) => one.id).sort()).toEqual([...first].sort());
    expect(mints.map((one) => one.keyvalues.draft)).toEqual(first.map(() => String(FIRST)));
    expect(memory.collections.nft_pages).toMatchObject([{ draftId: String(FIRST) }]);
  });

  test("a mint that was never finished hands its files over, and they go with the one that took them", async () => {
    site(FIRST, SECOND);
    await mintTo(FIRST);
    await mintTo(SECOND);
    await discardDraft(memoryDb as never, draftOf(FIRST), true);
    const files = Object.values(draftOf(SECOND).mint!.files).map((file) => file.cid);
    for (const cid of files) expect(pinnedCids()).toContain(cid);

    await discardDraft(memoryDb as never, draftOf(SECOND), true);
    for (const cid of files) expect(pinnedCids()).not.toContain(cid);
    expect(memory.collections.nft_pages).toEqual([]);
  });
});

describe("the page the site serves", () => {
  test("only for an artwork it shows", async () => {
    const DRAFT = new ObjectId();
    site(DRAFT);
    const { cid } = await mintTo(DRAFT);
    const db = memoryDb as never;
    expect(await shownPage(db, cid)).toBeNull();

    const artwork = { _id: new ObjectId(), categories: ["nft"], isPublic: true, nft: { chain: {} }, mint: { files: { artifact: { cid } } } };
    memory.collections.media = [artwork];
    expect(new TextDecoder().decode((await shownPage(db, cid))!)).toBe(PAGE);

    memory.collections.media = [{ ...artwork, isPublic: false }];
    expect(await shownPage(db, cid)).toBeNull();
    memory.collections.media = [{ ...artwork, nft: { chain: { retired: true } } }];
    expect(await shownPage(db, cid)).toBeNull();
  });
});
