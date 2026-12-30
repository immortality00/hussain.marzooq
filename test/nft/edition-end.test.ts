import { describe, expect, test } from "vitest";
import { openEditionEnd } from "@/components/nft/lib";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import type { ChainFacts } from "@/lib/nft/token-state";

// An open edition's end, shown on its card (Hussain, NFT3g Gate 2: minted open editions had lost it when the card's
// line became the collected count): the earlier of its listing's end and its edition's for one minted here, its
// own date for one sold elsewhere.

const SALE_END = "2026-12-20T10:00:00.000Z";
const MINT_END = "2026-12-15T10:00:00.000Z";

function item(editionType: PublicNftItem["nft"]["editionType"], facts: Partial<ChainFacts> | null, openUntil: string | null = null): PublicNftItem {
  return {
    id: "n1",
    title: "Open",
    description: null,
    location: null,
    event: null,
    year: null,
    tags: [],
    people: [],
    categories: ["nft"],
    appearances: [],
    mediaUrl: null,
    mediaType: "image",
    href: "/nft/open",
    play: null,
    nft: { price: null, currency: "XTZ", editionType, editionsTotal: null, editionsRemaining: null, openUntil, status: "available", marketplaceUrl: null },
    token: facts
      ? ({ facts: { edition: null, sale: null, commercialPriceMutez: null, salesPaused: false, ...facts } } as unknown as PublicNftItem["token"])
      : null,
  };
}

const edition = (mintEnd: string | null) => ({ cap: null, minted: 3, sold: 3, closed: false, mintEnd, floorMutez: 1, retired: false, historyCount: 0, commercialFloorMutez: null, commercial: false });
const sale = (end: string | null) => ({ priceMutez: 1, start: "2026-12-01T00:00:00.000Z", end, maxPerWallet: 5, paused: false });

describe("openEditionEnd", () => {
  test("minted here: the earlier of the listing's end and the edition's", () => {
    expect(openEditionEnd(item("open", { edition: edition(MINT_END), sale: sale(SALE_END) }))).toBe(MINT_END);
    expect(openEditionEnd(item("open", { edition: edition(null), sale: sale(SALE_END) }))).toBe(SALE_END);
    expect(openEditionEnd(item("open", { edition: edition(MINT_END), sale: null }))).toBe(MINT_END);
    expect(openEditionEnd(item("open", { edition: edition(null), sale: sale(null) }))).toBeNull();
  });

  test("sold elsewhere: its own date", () => {
    expect(openEditionEnd(item("open", null, SALE_END))).toBe(SALE_END);
  });

  test("only open editions", () => {
    expect(openEditionEnd(item("limited", { edition: edition(MINT_END), sale: sale(SALE_END) }))).toBeNull();
    expect(openEditionEnd(item("1/1", null, SALE_END))).toBeNull();
  });
});
