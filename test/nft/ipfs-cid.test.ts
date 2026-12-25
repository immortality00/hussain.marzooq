import { createHash } from "node:crypto";
import { describe, expect, test } from "vitest";
import { hexToText, isRegistrableUri, rawCidFromDigest, rawCidOf, textToHex } from "@/lib/nft/ipfs-cid";

// Token 0 and token 1 as registered on Shadownet (NFT2b), read from TzKT on 2026-11-28.
const SHADOWNET_HEX =
  "697066733a2f2f6261666b72656966736f703536796b7671766a75777536776c336c73636f6278647672717336366537336f6433667635786a347367706c62757169";
const SHADOWNET_URIS = [
  "ipfs://bafkreifsop56ykvqvjuwu6wl3lscobxdvrqs66e73od3fv5xj4sgplbuqi",
  "ipfs://bafkreiafqyyrsdnkanpsdq7ov3cepodjmczh37xrdinzavvp5bexn3zvya",
];

describe("the raw CIDv1 of a one-block file", () => {
  test("matches IPFS's own address for known content", async () => {
    // The empty file's raw sha2-256 CIDv1, as every IPFS implementation gives it.
    expect(await rawCidOf("")).toBe("bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku");
    expect(await rawCidOf(new Uint8Array())).toBe("bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku");
  });

  test("is always registrable, whatever the bytes", async () => {
    for (const text of ["{}", "a", "Hussain.Art Collector Licence v1.0", "x".repeat(5000), "ü€😀"]) {
      const cid = await rawCidOf(text);
      expect(cid).toBe(rawCidFromDigest(createHash("sha256").update(text).digest()));
      expect(isRegistrableUri(`ipfs://${cid}`)).toBe(true);
    }
  });

  test("refuses a digest of the wrong length", () => {
    expect(() => rawCidFromDigest(new Uint8Array(31))).toThrow();
  });
});

describe("the contract's link rule", () => {
  test("the two Shadownet registrations pass", () => {
    for (const uri of SHADOWNET_URIS) expect(isRegistrableUri(uri)).toBe(true);
    expect(textToHex(SHADOWNET_URIS[0]!)).toBe(SHADOWNET_HEX);
    expect(hexToText(SHADOWNET_HEX)).toBe(SHADOWNET_URIS[0]);
  });

  test.each([
    ["a chunked (dag-pb) file", "ipfs://bafybeiaz5ge24qwbtl5c24l6sg2dw2uk32hyziwzrixqtg3vnk6fvyph7q"],
    ["one character short", SHADOWNET_URIS[0]!.slice(0, -1)],
    ["one character long", `${SHADOWNET_URIS[0]}a`],
    ["a path after it", `${SHADOWNET_URIS[0]}/x`],
    ["capitals", SHADOWNET_URIS[0]!.toUpperCase()],
    ["a non-canonical last character", `${SHADOWNET_URIS[0]!.slice(0, -1)}b`],
    ["a length that isn't 32 bytes (the character after bafkrei past h)", `${SHADOWNET_URIS[0]!.slice(0, 14)}i${SHADOWNET_URIS[0]!.slice(15)}`],
    ["a digit there", `${SHADOWNET_URIS[0]!.slice(0, 14)}2${SHADOWNET_URIS[0]!.slice(15)}`],
    ["https", SHADOWNET_URIS[0]!.replace("ipfs://", "https://")],
    ["a CIDv0", "ipfs://QmYwAPJzv5CZsnA625s3Xf2nemtYgPpHdWEz79ojWnPbdG"],
    ["not text", 42],
  ])("refuses %s", (_name, uri) => {
    expect(isRegistrableUri(uri)).toBe(false);
  });

  test("text round-trips through hex, and broken hex or UTF-8 reads as null", () => {
    expect(hexToText(textToHex("Exhibited — Paris 2026"))).toBe("Exhibited — Paris 2026");
    expect(hexToText("zz")).toBeNull();
    expect(hexToText("abc")).toBeNull();
    expect(hexToText("ff")).toBeNull();
  });
});
