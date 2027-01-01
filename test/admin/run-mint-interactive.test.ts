// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from "vitest";

const { did, note } = vi.hoisted(() => {
  const did = { steps: [] as [string, unknown][], wallet: "ok" as "ok" | "cancelled" };
  const note = (name: string, answer: unknown) => async (input: unknown, more?: unknown) => {
    did.steps.push([name, more === undefined ? input : [input, more]]);
    return answer;
  };
  return { did, note };
});

vi.mock("@/lib/client/nft-renditions", () => {
  const picture = (width: number) => ({ blob: new Blob(["x".repeat(width)]), width, height: width });
  return { makeRenditions: note("pictures", { original: { width: 2400, height: 2400 }, display: picture(2048), thumbnail: picture(350) }) };
});
vi.mock("@/lib/client/nft-admin-api", () => ({
  newMintDraft: async () => "draft-1",
  pinArtworkFolder: note("folder", "folder-1"),
  buildMintMetadata: note("metadata", { metadataUri: `ipfs://bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku`, registration: { cap: 3, mintEnd: null, floorMutez: 2_000_000, commercialFloorMutez: null } }),
  discardMintDraft: note("discard", undefined),
  finishMintDraft: note("save", { item: {}, listItem: {} }),
}));
vi.mock("@/lib/client/pinata-upload", () => ({
  uploadToPinata: async (input: { kind: string; file: Blob }) => {
    did.steps.push(["pinata", input.kind], [`pinned ${input.kind}`, input.file]);
    return { id: `${input.kind}-1` };
  },
}));
vi.mock("@/lib/client/cloudinary-direct-upload", () => ({ uploadFileToCloudinary: note("site copy", { publicId: "copy", secureUrl: "https://res.cloudinary.com/demo/x.jpg", resourceType: "image" }) }));
vi.mock("@/lib/client/cleanup-uploaded-asset", () => ({ cleanupUploadedAsset: () => did.steps.push(["site copy deleted", null]) }));
vi.mock("@/lib/client/royalties-along", () => ({ royaltiesAlong: () => undefined }));
vi.mock("@/lib/client/tezos-wallet", () => ({
  nextTokenId: async () => 7,
  sendCalls: async () => {
    if (did.wallet === "cancelled") throw Object.assign(new Error("[ABORTED_ERROR]:The action was aborted by the user."), { errorType: "ABORTED_ERROR" });
    return { hash: "oo1" };
  },
}));
vi.mock("@/app/admin/(protected)/media/lib/mint/wait-for-chain", () => ({ waitForRegistration: async () => ({ state: "registered", tokenId: "7" }) }));

import { runMint } from "@/app/admin/(protected)/media/lib/mint/run-mint";
import { NO_PHOTO_DETAILS, type PhotoDetails } from "@/lib/photo-details";
import { cameraBlock, headOf, JFIF, latin1, photoFile, PICTURE } from "@/test/support/photos";

const page = new File(["<!doctype html>"], "index.html", { type: "text/html" });
const cover = new File(["cover"], "cover.jpg", { type: "image/jpeg" });
const HIS: PhotoDetails = { ...NO_PHOTO_DETAILS, name: "Hussain Marzooq", website: "https://hussain.art", updatedAt: "2027-01-01T00:00:00.000Z" };
const mint = (file: File = cover, folder: File | null = page) =>
  runMint(
    { file, page: folder, details: HIS, media: { title: "Dancer" }, edition: { type: "limited", total: 3 }, choices: { royalty: "10", showPeople: false, free: false, commercial: false } },
    () => undefined
  );
const steps = (name: string) => did.steps.filter(([step]) => step === name).map(([, input]) => input);

beforeEach(() => {
  did.steps = [];
  did.wallet = "ok";
});

test("an interactive artwork goes up as its folder; its cover makes the pictures and the site copy", async () => {
  expect(await mint()).toMatchObject({ ok: true, tokenId: 7 });
  expect(steps("folder")).toEqual([{ draftId: "draft-1", page, cover }]);
  expect(steps("pinata")).toEqual(["display", "thumbnail"]);
  expect(steps("pictures")).toEqual([cover]);
  expect(steps("site copy")).toEqual([[cover, expect.any(String)]]);
  const [metadata] = steps("metadata") as { files: Record<string, unknown> }[];
  expect(metadata!.files).toMatchObject({ artifact: { id: "folder-1", folder: true }, display: { id: "display-1", width: 2048 }, thumbnail: { id: "thumbnail-1", width: 350 } });
});

test("cancelled in the wallet: nothing is saved and what went up is given back", async () => {
  did.wallet = "cancelled";
  const outcome = await mint();
  expect(outcome).toMatchObject({ ok: false, registeredDraftId: null });
  expect(steps("discard")).toEqual([["draft-1", true]]);
  expect(steps("save")).toEqual([]);
});

test("a photo's original goes up saying his details as they are now; everything else is made from that same file", async () => {
  const sent = photoFile([JFIF, cameraBlock({ main: { 0x013b: { text: "Hussain Marzooq" }, 0x8298: { text: "www.hussain-marzooq.com Hussain Marzooq" } }, camera: { 0xa431: { text: "073121000601" } } })]);
  const outcome = await runMint(
    { file: sent, page: null, details: { ...HIS, copyright: "Hussain Marzooq" }, media: { title: "Muse" }, edition: { type: "1/1" }, choices: { royalty: "10", showPeople: false, free: false, commercial: false } },
    () => undefined
  );
  expect(outcome).toMatchObject({ ok: true, left: null });
  const [original] = steps("pinned artifact") as File[];
  const bytes = new Uint8Array(await original!.arrayBuffer());
  expect([...bytes.subarray(headOf(bytes).scanAt)]).toEqual([...PICTURE]);
  expect(latin1(bytes)).toContain("https://hussain.art");
  expect(latin1(bytes)).toContain("073121000601");
  expect(latin1(bytes)).not.toContain("hussain-marzooq.com");
  expect(steps("pictures")).toEqual([original]);
  expect(steps("site copy")).toEqual([[original, expect.any(String)]]);
  const [metadata] = steps("metadata") as { files: { artifact: unknown } }[];
  expect(metadata!.files.artifact).toEqual({ id: "artifact-1", width: 2400, height: 2400, size: original!.size });
});

test("an original that names someone else is minted as it is, and the mint says so", async () => {
  const guest = photoFile([cameraBlock({ main: { 0x013b: { text: "Ali Hassan" } } })], "guest.jpg");
  expect(await mint(guest, null)).toMatchObject({ ok: true, left: "“guest.jpg” left as it is: it names “Ali Hassan”." });
  expect(steps("pinned artifact")).toEqual([guest]);
});
