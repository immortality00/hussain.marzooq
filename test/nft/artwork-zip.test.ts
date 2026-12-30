// @vitest-environment jsdom
import { strToU8, zipSync, type Zippable } from "fflate";
import { describe, expect, test } from "vitest";
import { isZip, readArtworkZip } from "@/lib/client/artwork-zip";

const PAGE = strToU8("<!doctype html><title>Dancer</title>");
const COVER = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const NEEDS = "The .zip must hold index.html and cover.jpg or cover.png, and nothing else.";

const zip = (files: Zippable) => new File([zipSync(files) as Uint8Array<ArrayBuffer>], "artwork.zip", { type: "application/zip" });
const bytesOf = async (file: File) => new Uint8Array(await file.arrayBuffer());

describe("an interactive artwork's .zip", () => {
  test("gives its page and its cover unchanged", async () => {
    const { page, cover } = await readArtworkZip(zip({ "index.html": PAGE, "cover.jpg": COVER }));
    expect([page.name, page.type, cover.name, cover.type]).toEqual(["index.html", "text/html", "cover.jpg", "image/jpeg"]);
    expect([...(await bytesOf(page))]).toEqual([...PAGE]);
    expect([...(await bytesOf(cover))]).toEqual([...COVER]);
  });

  test("made from a folder on a Mac: the folder and macOS's own files don't count", async () => {
    const { page, cover } = await readArtworkZip(
      zip({ "dancer/index.html": PAGE, "dancer/cover.png": COVER, "dancer/.DS_Store": COVER, "__MACOSX/dancer/._index.html": COVER })
    );
    expect([page.name, cover.name, cover.type]).toEqual(["index.html", "cover.png", "image/png"]);
  });

  test.each<[string, Zippable, string]>([
    ["no cover", { "index.html": PAGE }, NEEDS],
    ["no page", { "cover.jpg": COVER }, NEEDS],
    ["a file it can't use", { "index.html": PAGE, "cover.jpg": COVER, "app.js": PAGE }, NEEDS],
    ["both covers", { "index.html": PAGE, "cover.jpg": COVER, "cover.png": COVER }, NEEDS],
    ["the two in different folders", { "a/index.html": PAGE, "b/cover.jpg": COVER }, NEEDS],
    ["a page that unpacks to more than 4 MB", { "index.html": new Uint8Array(5 * 1024 * 1024), "cover.jpg": COVER }, "The page and its cover can be up to 4 MB together."],
  ])("refuses one with %s", async (_name, files, reason) => {
    await expect(readArtworkZip(zip(files))).rejects.toThrow(reason);
  });

  test("a file that isn't a .zip inside, and one that is recognised by its name alone", async () => {
    await expect(readArtworkZip(new File(["nope"], "artwork.zip"))).rejects.toThrow("The .zip could not be opened.");
    expect(isZip(new File([], "Artwork.ZIP"))).toBe(true);
    expect(isZip(new File([], "photo.jpg", { type: "image/jpeg" }))).toBe(false);
  });
});
