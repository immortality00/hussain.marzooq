import { describe, expect, test } from "vitest";
import { isListedNft, workAddress, workDisciplines, workNameOf, workPageTitle, workPath } from "@/lib/media-address";

const LISTED = { editionType: "1/1", status: "available" };
const ALL = new Set(["photography", "videography", "nft"]);

describe("where a work lives", () => {
  test("by its listings' rules: photos on Photography, films on Videography, NFTs on the NFT page", () => {
    expect(workDisciplines({ type: "image", categories: ["photography"] })).toEqual(["photography"]);
    expect(workDisciplines({ type: "embed", categories: ["videography"] })).toEqual(["videography"]);
    expect(workDisciplines({ type: "video", categories: ["videography"] })).toEqual(["videography"]);
    expect(workDisciplines({ type: "image", categories: ["nft", "photography"], nft: LISTED })).toEqual([
      "photography",
      "nft",
    ]);
  });

  test("nowhere when no listing shows it", () => {
    expect(workDisciplines({ type: "image", categories: ["videography"] })).toEqual([]);
    expect(workDisciplines({ type: "video", categories: ["photography"] })).toEqual([]);
    expect(workDisciplines({ type: "image", categories: ["showreel"] })).toEqual([]);
    expect(workDisciplines({ type: "image", categories: ["nft"], nft: { status: "available" } })).toEqual([]);
  });

  test("a retired NFT is off the NFT page", () => {
    expect(isListedNft({ ...LISTED, chain: { retired: true } })).toBe(false);
    expect(isListedNft(LISTED)).toBe(true);
  });
});

describe("a work's address", () => {
  test("is its first discipline whose page is on", () => {
    const doc = { _id: "id1", slug: "dune", type: "image", categories: ["nft", "photography"], nft: LISTED };
    expect(workAddress(doc, ALL)).toBe("/photography/dune");
    expect(workAddress(doc, new Set(["nft"]))).toBe("/nft/dune");
    expect(workAddress(doc, new Set(["videography"]))).toBeNull();
  });

  test("uses the work's id until it has a name", () => {
    expect(workNameOf({ _id: "6745a1b2c3d4e5f6a7b8c9d0" })).toBe("6745a1b2c3d4e5f6a7b8c9d0");
    expect(workPath("videography", "show")).toBe("/videography/show");
  });
});

test("a work's page is titled like every page of the site", () => {
  expect(workPageTitle("Dune")).toBe("Dune — Hussain.Art");
  expect(workPageTitle("  ")).toBe("Untitled — Hussain.Art");
});
