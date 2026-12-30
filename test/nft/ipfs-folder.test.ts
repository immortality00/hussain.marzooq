import { describe, expect, test } from "vitest";
import { rawCidOf } from "@/lib/nft/ipfs-cid";
import { folderCidOf } from "@/lib/nft/ipfs-folder";

const text = (value: string) => new TextEncoder().encode(value);
const page = (value: string) => ({ name: "index.html", bytes: text(value) });

describe("a folder's IPFS address", () => {
  // The address Pinata gave these two files on 2026-12-30 (the cover is longer than one block).
  test("is the one Pinata gives the same files, in any order", async () => {
    const files = [page("<!doctype html><title>test</title><p>folder test v3 1798647557</p>"), { name: "cover.jpg", bytes: new Uint8Array(600_000).fill(7) }];
    const cid = "bafybeibyaywgkimlcfago4nmeov3hirnnl3vabdlrkjnhj332z4dg766su";
    expect(await folderCidOf(files)).toBe(cid);
    expect(await folderCidOf([...files].reverse())).toBe(cid);
  });

  test("changes with one letter of a file or of a name", async () => {
    const cover = { name: "cover.jpg", bytes: text("x") };
    const cid = await folderCidOf([page("one"), cover]);
    expect(await folderCidOf([page("onf"), cover])).not.toBe(cid);
    expect(await folderCidOf([page("one"), { ...cover, name: "cover.png" }])).not.toBe(cid);
  });

  test("a file on its own keeps the address it had before", async () => {
    // IPFS's own address of an empty file.
    expect(await rawCidOf("")).toBe("bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku");
  });

  test("refuses a file too large for one level of links", async () => {
    await expect(folderCidOf([{ name: "big", bytes: new Uint8Array(262_144 * 174 + 1) }])).rejects.toThrow("too large");
  });
});
