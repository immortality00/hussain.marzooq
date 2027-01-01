import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ObjectId } from "mongodb";
import { memory, resetMemoryDb } from "@/test/support/memory-db";
import { rawCidOf } from "@/lib/nft/ipfs-cid";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";

const { pinata, limited, dbDown } = vi.hoisted(() => ({
  limited: { on: false },
  dbDown: { on: false },
  pinata: {
    ready: true,
    files: new Map<string, Record<string, unknown>>(),
    pinned: [] as { name: string; text: string; keyvalues: Record<string, string> }[],
    deleted: [] as string[],
    listed: [] as Record<string, unknown>[],
    labelled: [] as [string, Record<string, string>][],
    links: [] as Record<string, unknown>[],
    fail: "",
    wrongCid: false,
  },
}));

vi.mock("@/lib/auth/admin", () => ({ requireAdminOr401: async () => null }));
vi.mock("@/lib/server/db", async () => {
  const { memoryDb } = await import("@/test/support/memory-db");
  return {
    getDb: async () => {
      if (dbDown.on) throw Object.assign(new Error("Server selection timed out after 10000 ms"), { name: "MongoServerSelectionError" });
      return memoryDb;
    },
  };
});
vi.mock("@/lib/server/request-guards", () => ({
  consumeFixedWindowRateLimit: async () => ({ limited: limited.on, count: 1, resetAt: "" }),
}));
vi.mock("@/lib/server/pinata", () => ({
  pinataReady: () => pinata.ready,
  createUploadLink: async (input: Record<string, unknown>) => {
    if (pinata.fail) throw new Error(pinata.fail);
    pinata.links.push(input);
    return "https://uploads.pinata.cloud/v3/files/signed";
  },
  getPinataFile: async (id: string) => {
    const file = pinata.files.get(id);
    if (!file) throw new Error("Pinata answered 404: not found");
    return file;
  },
  pinText: async (input: { name: string; text: string; keyvalues: Record<string, string> }) => {
    if (pinata.fail) throw new Error(pinata.fail);
    pinata.pinned.push(input);
    const cid = pinata.wrongCid && input.keyvalues.kind === "metadata" ? "bafybeiaz5ge24qwbtl5c24l6sg2dw2uk32hyziwzrixqtg3vnk6fvyph7q" : await rawCidOf(input.text);
    return { id: `pin-${pinata.pinned.length}`, cid, name: input.name, size: input.text.length, mimeType: "text/plain", keyvalues: input.keyvalues };
  },
  listPinataFilesFor: async () => pinata.listed,
  deletePinataFile: async (id: string) => {
    pinata.deleted.push(id);
  },
  labelPinataFile: async (id: string, labels: Record<string, string>) => {
    pinata.labelled.push([id, labels]);
  },
}));

import { POST as newDraft } from "@/app/api/admin/nft/drafts/route";
import { POST as buildMetadata } from "@/app/api/admin/nft/metadata/route";
import { POST as uploadLink } from "@/app/api/admin/nft/upload-link/route";

const FILE_CID = "bafybeiaz5ge24qwbtl5c24l6sg2dw2uk32hyziwzrixqtg3vnk6fvyph7q";
const IDS = {
  artifact: "11111111-1111-4111-8111-111111111111",
  display: "22222222-2222-4222-8222-222222222222",
  thumbnail: "33333333-3333-4333-8333-333333333333",
};
const DRAFT = new ObjectId();
const PUBLIC_PERSON = new ObjectId();
const HIDDEN_PERSON = new ObjectId();
const SETTINGS = { _id: "tezos:shadownet", royaltyPercent: 10, minimumPriceMutez: 5_000_000, absoluteMinimumMutez: 2_000_000, commercialMinimumMutez: 20_000_000, updatedAt: new Date() };

const post = (handler: (req: Request) => Promise<Response>, body: unknown) =>
  handler(new Request("http://localhost/api", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));

const files = (over: Record<string, unknown> = {}) => ({
  artifact: { id: IDS.artifact, width: 4000, height: 6000, size: 10_000 },
  display: { id: IDS.display, width: 1365, height: 2048 },
  thumbnail: { id: IDS.thumbnail, width: 233, height: 350 },
  ...over,
});

const media = (over: Record<string, unknown> = {}) => ({
  title: "Dune",
  description: "Sand at dusk.",
  categories: ["nft"],
  tags: ["fashion"],
  peopleIds: [String(PUBLIC_PERSON), String(HIDDEN_PERSON)],
  isPublic: true,
  type: "image",
  secureUrl: "https://res.cloudinary.com/demo/image/upload/v1/hm_visuals/media/nfts/dune.jpg",
  publicId: "hm_visuals/media/nfts/dune",
  resourceType: "image",
  ...over,
});

const body = (over: Record<string, unknown> = {}) => ({
  draftId: String(DRAFT),
  files: files(),
  edition: { type: "1/1" },
  choices: { royalty: "10", showPeople: false, free: false, commercial: false },
  media: media(),
  ...over,
});

function seedFile(kind: string, over: Record<string, unknown> = {}) {
  const id = IDS[kind as keyof typeof IDS];
  const type = kind === "artifact" ? "image/png" : "image/jpeg";
  pinata.files.set(id, { id, cid: FILE_CID, name: `${kind}.jpg`, size: 10_100, mimeType: type, keyvalues: { draft: String(DRAFT), kind }, ...over });
}

beforeEach(() => {
  process.env.NFT_TEST_MINTING = "1";
  vi.stubEnv("CLOUDINARY_CLOUD_NAME", "demo");
  resetMemoryDb({
    nft_collections: [{ ...SETTINGS }],
    nft_drafts: [{ _id: DRAFT, state: "open", network: "shadownet", createdAt: new Date(), updatedAt: new Date() }],
    people_profiles: [
      { _id: PUBLIC_PERSON, name: "Sara", isPublic: true },
      { _id: HIDDEN_PERSON, name: "Hidden Person", isPublic: false },
    ],
    media_tags: [
      { slug: "fashion", label: "Fashion", isActive: true },
      { slug: "interactive-nft", label: "Interactive NFT", isActive: true },
      { slug: "switched-off", label: "Switched Off", isActive: false },
    ],
  });
  Object.assign(pinata, { ready: true, pinned: [], deleted: [], listed: [], labelled: [], links: [], fail: "", wrongCid: false });
  pinata.files.clear();
  for (const kind of ["artifact", "display", "thumbnail"]) seedFile(kind);
  limited.on = false;
  dbDown.on = false;
});

afterEach(() => {
  delete process.env.NFT_TEST_MINTING;
  vi.unstubAllEnvs();
});

const draft = () => memory.collections.nft_drafts![0] as Record<string, unknown>;

describe("POST /api/admin/nft/drafts", () => {
  test("gives a new draft id once the collection's prices are set", async () => {
    const res = await newDraft();
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.draftId).toMatch(/^[0-9a-f]{24}$/);
    expect(memory.collections.nft_drafts).toHaveLength(2);
  });

  test("refuses before the prices are set, while minting is closed, without Pinata or past the limit", async () => {
    memory.collections.nft_collections = [];
    expect((await newDraft()).status).toBe(409);
    memory.collections.nft_collections = [{ ...SETTINGS }];
    delete process.env.NFT_TEST_MINTING;
    expect((await newDraft()).status).toBe(403);
    process.env.NFT_TEST_MINTING = "1";
    pinata.ready = false;
    expect((await newDraft()).status).toBe(503);
    pinata.ready = true;
    limited.on = true;
    expect((await newDraft()).status).toBe(429);
  });
});

describe("POST /api/admin/nft/upload-link", () => {
  test("gives a link for one kind of file, tagged with the draft, with a clean name", async () => {
    const res = await post(uploadLink, { draftId: String(DRAFT), kind: "artifact", fileName: "../My Photo!.PNG" });
    expect(res.status).toBe(200);
    expect(pinata.links[0]).toEqual({ draftId: String(DRAFT), kind: "artifact", fileName: "My-Photo-.PNG" });
    await post(uploadLink, { draftId: String(DRAFT), kind: "display", fileName: "evil.exe" });
    expect(pinata.links[1]).toMatchObject({ fileName: "display.jpg" });
  });

  test.each([
    ["not json", "{nope"],
    ["an array", "[]"],
    ["no draft", { kind: "artifact" }],
    ["an operator as id", { draftId: { $gt: "" }, kind: "artifact" }],
    ["an unknown kind", { draftId: String(DRAFT), kind: "script" }],
    ["an oversized body", { draftId: String(DRAFT), kind: "artifact", fileName: "x".repeat(3000) }],
  ])("refuses %s", async (_name, input) => {
    expect((await post(uploadLink, input)).status).toBe(400);
  });

  test("an unknown draft is 404, a registered one 409, Pinata's failure 502", async () => {
    expect((await post(uploadLink, { draftId: String(new ObjectId()), kind: "artifact" })).status).toBe(404);
    draft().state = "registered";
    expect((await post(uploadLink, { draftId: String(DRAFT), kind: "artifact" })).status).toBe(409);
    draft().state = "open";
    pinata.fail = "Pinata answered 401: bad key";
    const res = await post(uploadLink, { draftId: String(DRAFT), kind: "artifact" });
    expect(res.status).toBe(502);
    expect((await res.json()).error).toBe("Pinata answered 401: bad key");
  });
});

describe("POST /api/admin/nft/metadata", () => {
  test("pins the licence and metadata at the exact address the contract accepts, and builds the draft", async () => {
    const res = await post(buildMetadata, body());
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.registration).toEqual({ cap: 1, mintEnd: null, floorMutez: 2_000_000, commercialFloorMutez: null });
    const metadata = pinata.pinned.find((pin) => pin.keyvalues.kind === "metadata")!;
    expect(json.metadataUri).toBe(`ipfs://${await rawCidOf(metadata.text)}`);
    expect(metadata.keyvalues).toEqual({ draft: String(DRAFT), kind: "metadata" });

    const token = JSON.parse(metadata.text);
    expect(token.name).toBe("Dune");
    expect(token.royalties).toEqual({ decimals: "4", shares: { [TEZOS_CONTRACTS.payout]: "1000" } });
    expect(token.attributes.find((a: { name: string }) => a.name === "People")).toBeUndefined();
    expect(token.formats[0].fileSize).toBe(10_000);

    expect(draft()).toMatchObject({ state: "built", title: "Dune", registration: json.registration });
    expect((draft().mint as Record<string, unknown>).metadataUri).toBe(json.metadataUri);
    expect((draft().media as Record<string, unknown>).title).toBe("Dune");
  });

  test.each([
    ["two paragraphs", "  Just a small interactive NFT for New Year \n\nHappy New Year 2027  ", "Just a small interactive NFT for New Year \n\nHappy New Year 2027"],
    ["none", "", undefined],
  ])("the token's description is the one the site will show, and nothing else (%s)", async (_name, typed, shown) => {
    expect((await post(buildMetadata, body({ media: media({ description: typed }) }))).status).toBe(200);
    const token = JSON.parse(pinata.pinned.find((pin) => pin.keyvalues.kind === "metadata")!.text);
    expect(token.description).toBe(shown);
    // The artwork is saved from the draft's media, and the admin shows the draft's mint as the token's own words.
    expect((draft().media as Record<string, unknown>).description).toBe(shown ?? "");
    expect((draft().mint as Record<string, unknown>).description).toBe(shown ?? "");
    expect(token.artistStatement).toMatch(/^Every work is a decision — .+ the soul of the creator\.$/);
  });

  test("the token's tags are the names the site shows, never their web-address form", async () => {
    const res = await post(buildMetadata, body({ media: media({ tags: ["interactive-nft", "switched-off", "fashion", "never-made"] }) }));
    expect(res.status).toBe(200);
    const token = JSON.parse(pinata.pinned.find((pin) => pin.keyvalues.kind === "metadata")!.text);
    expect(token.tags).toEqual(["Interactive NFT", "Fashion"]);
    expect((draft().mint as Record<string, unknown>).tags).toEqual(["Interactive NFT", "Fashion"]);
    // The site itself keeps the web-address form, which its tag pages are found by.
    expect((draft().media as Record<string, unknown>).tags).toEqual(["interactive-nft", "switched-off", "fashion", "never-made"]);
  });

  test("the original's own file name is nowhere in the token", async () => {
    seedFile("artifact", { name: "Client-Sara-private-edit-3.png" });
    seedFile("display", { name: "Client-Sara-private-edit-2.jpg" });
    expect((await post(buildMetadata, body())).status).toBe(200);
    const { text } = pinata.pinned.find((pin) => pin.keyvalues.kind === "metadata")!;
    expect(text).not.toContain("Client");
    expect(JSON.parse(text).formats.map((format: { fileName: string }) => format.fileName)).toEqual(["artifact.png", "display.jpg", "thumbnail.jpg"]);
  });

  test("free, commercial rights and people's names", async () => {
    const res = await post(buildMetadata, body({ choices: { royalty: "12.5", showPeople: true, free: true, commercial: true } }));
    const json = await res.json();
    expect(json.registration).toEqual({ cap: 1, mintEnd: null, floorMutez: 1, commercialFloorMutez: 20_000_000 });
    const token = JSON.parse(pinata.pinned.find((pin) => pin.keyvalues.kind === "metadata")!.text);
    expect(token.attributes).toContainEqual({ name: "People", value: "Sara" });
    expect(token.attributes.find((a: { name: string }) => a.name === "Commercial rights").value).toContain("https://hussain.art/nft");
    expect(token.royalties.shares[TEZOS_CONTRACTS.payout]).toBe("1250");
  });

  test("an address Pinata got wrong is refused, its pin deleted, and the draft left as it was", async () => {
    pinata.wrongCid = true;
    const res = await post(buildMetadata, body());
    expect(res.status).toBe(502);
    expect(pinata.deleted).toHaveLength(1);
    expect(draft().state).toBe("open");
  });

  test.each([
    ["no collection prices", () => (memory.collections.nft_collections = []), 409],
    ["a missing title", () => undefined, 400, { media: media({ title: " " }) }],
    ["not an NFT", () => undefined, 400, { media: media({ categories: ["photography"], secureUrl: "https://res.cloudinary.com/demo/image/upload/v1/hm_visuals/media/photography/dune.jpg", publicId: "hm_visuals/media/photography/dune" }) }],
    ["a video link", () => undefined, 400, { media: media({ type: "embed", embedUrl: "https://youtu.be/dQw4w9WgXcQ" }) }],
    ["a file outside the NFT folder", () => undefined, 400, { media: media({ secureUrl: "https://res.cloudinary.com/demo/image/upload/v1/elsewhere/dune.jpg", publicId: "elsewhere/dune" }) }],
    ["a one-copy limited edition", () => undefined, 400, { edition: { type: "limited", total: 1 } }],
    ["commercial rights on an edition", () => undefined, 400, { edition: { type: "limited", total: 5 }, choices: { royalty: "10", showPeople: false, free: false, commercial: true } }],
    ["a royalty over 25%", () => undefined, 400, { choices: { royalty: "30", showPeople: false, free: false, commercial: false } }],
    ["no files", () => undefined, 400, { files: {} }],
    ["a file that isn't the size the browser sent", () => seedFile("artifact", { size: 90_000 }), 400],
    ["a folder this site didn't pin", () => seedFile("artifact", { mimeType: "directory" }), 400, { files: files({ artifact: { id: IDS.artifact, folder: true } }) }],
    ["a type its kind doesn't allow", () => seedFile("display", { mimeType: "image/png" }), 400],
    ["an oversized thumbnail", () => seedFile("thumbnail", { size: 2 * 1024 * 1024 }), 400],
  ])("refuses %s", async (_name, setup, status, over: Record<string, unknown> = {}) => {
    setup();
    expect((await post(buildMetadata, body(over))).status).toBe(status);
    expect(draft().state).toBe("open");
  });

  test.each([
    ["not json", "{nope", 400],
    ["an array", "[]", 400],
    ["no draft", { files: files() }, 400],
    ["an operator as draft", { draftId: { $ne: "" } }, 400],
    ["a 40 KB body", { draftId: String(DRAFT), pad: "x".repeat(40_000) }, 400],
    ["an unknown draft", { draftId: String(new ObjectId()) }, 404],
  ])("answers %s with %i", async (_name, input, status) => {
    expect((await post(buildMetadata, input)).status).toBe(status);
  });

  test("a registered draft can't be built again; Pinata failing is a 502; the database down a 503", async () => {
    draft().state = "registered";
    expect((await post(buildMetadata, body())).status).toBe(409);
    draft().state = "open";
    pinata.fail = "Pinata answered 500: busy";
    expect((await post(buildMetadata, body())).status).toBe(502);
    pinata.fail = "";
    dbDown.on = true;
    expect((await post(buildMetadata, body())).status).toBe(503);
  });

  test("a rebuild removes the draft's files the new record doesn't use", async () => {
    pinata.listed = [
      { id: "old-metadata", keyvalues: { draft: String(DRAFT), kind: "metadata" } },
      { id: IDS.artifact, keyvalues: { draft: String(DRAFT), kind: "artifact" } },
    ];
    await post(buildMetadata, body());
    expect(pinata.deleted).toEqual(["old-metadata"]);
  });
});
