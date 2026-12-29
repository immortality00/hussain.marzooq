import { describe, expect, test } from "vitest";
import { collectorOffers, topOffer } from "@/lib/nft/collector-offers";
import type { PublicNftItem } from "@/lib/server/public-nfts";

// A collector sees the offers that concern them without opening each artwork (NFT3i Gate 2).

const ME = "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq";
const OTHER = "tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb";
const NOW = new Date("2026-12-24T12:00:00Z");
const offer = (id: number, tez: number, maker: string, expiry = "2027-01-01T00:00:00Z") => ({ id, maker, amountMutez: tez * 1_000_000, expiry });
const item = (tokenId: number, offers: object[], over: object = {}, facts: object = {}) =>
  ({ id: `m${tokenId}`, token: { tokenId, collectHere: true, facts: { offers, offersRoyalty: 1000, salesPaused: false, ...facts }, ...over } }) as unknown as PublicNftItem;
const ids = (list: { offer: { id: number } }[]) => list.map((entry) => entry.offer.id);

describe("collectorOffers", () => {
  const items = [
    item(1, [offer(1, 3, ME), offer(2, 4, OTHER)]),
    item(2, [offer(3, 9, OTHER), offer(4, 1, ME, "2026-12-01T00:00:00Z"), offer(5, 20, OTHER, "2026-12-01T00:00:00Z")]),
    { id: "hand-entered", token: null } as unknown as PublicNftItem,
  ];

  test("its own offers, newest first, the expired ones too: their tez is still out", () => {
    expect(ids(collectorOffers(items, ME, {}, NOW).made)).toEqual([4, 1]);
  });

  test("offers on what it holds, highest first; never its own, nor an expired one", () => {
    expect(ids(collectorOffers(items, ME, { "1": 1, "2": 2 }, NOW).received)).toEqual([3, 2]);
    expect(ids(collectorOffers(items, ME, { "1": 1 }, NOW).received)).toEqual([2]);
    expect(collectorOffers(items, ME, null, NOW).received).toEqual([]);
  });

  test("none it couldn't accept: no royalty recorded, all sales paused; none at all with no wallet or not open here", () => {
    const held = { "1": 1 };
    expect(collectorOffers([item(1, [offer(2, 4, OTHER)], {}, { offersRoyalty: null })], ME, held, NOW).received).toEqual([]);
    expect(collectorOffers([item(1, [offer(2, 4, OTHER)], {}, { salesPaused: true })], ME, held, NOW).received).toEqual([]);
    expect(collectorOffers([item(1, [offer(1, 3, ME)], { collectHere: false })], ME, held, NOW).made).toEqual([]);
    expect(collectorOffers(items, null, held, NOW)).toEqual({ made: [], received: [] });
  });

  test("offers made on objkt count too, by what they pay the holder; its own there are taken back there", () => {
    const market = (id: number, tez: number, maker: string) => ({ id, maker, amountMutez: tez * 1_000_000, currency: "oXTZ", expiry: null, royalty: 1000, fee: 500 });
    const both = item(1, [offer(7, 4.8, OTHER)], { marketOffers: [market(7, 5, OTHER), market(8, 6, ME)] });
    const { made, received } = collectorOffers([both], ME, { "1": 1 }, NOW);
    expect(made).toEqual([]);
    expect(received.map(({ offer }) => offer.key)).toEqual(["site:7", "objkt:7"]);
    expect(topOffer(both, NOW)).toMatchObject({ key: "objkt:8", currency: "oXTZ" });
    // A pause of all sales stops his own contract, never objkt.
    const paused = item(1, [offer(7, 4.8, OTHER)], { marketOffers: [market(7, 5, OTHER)] }, { salesPaused: true });
    expect(collectorOffers([paused], ME, { "1": 1 }, NOW).received.map(({ offer }) => offer.key)).toEqual(["objkt:7"]);
  });

  test("the card's highest offer leaves out expired ones", () => {
    expect(topOffer(items[1]!, NOW)?.id).toBe(3);
    expect(topOffer(item(3, []), NOW)).toBeNull();
    expect(topOffer(items[2]!, NOW)).toBeNull();
  });
});
