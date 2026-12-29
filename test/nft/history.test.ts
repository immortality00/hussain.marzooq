import { describe, expect, test } from "vitest";
import { buildHistory, historyLabel, marketplaceName, resaleSummary, type ChainCall, type MarketEvent } from "@/lib/nft/history";

// Built from the Gate 2 test on Shadownet (2026-12-01): token #4 registered, listed at 2 tez, two copies bought for
// 4 tez, the sale paused; then a collector sends one, lists the other on objkt and sells it. Since v4 (NFT2d) the
// copies exist from registration, held by the collection, and a purchase is the collection's `buy` handing them over;
// here the edition is closed at the end, destroying the 8 copies still held.

const ADMIN = "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP";
const COLLECTOR = "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq";
const FRIEND = "tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb";
const BUYER = "tz2HVjeefNcwarykgchJcf296DSsUyBCApHD";
const COLLECTION = "KT1G7ND8UzBnK1Wiz19p2EJjnxQZEWQaUTbq";
const SALE = "KT1EKqvJjAznCVBwkpbFKuTHxqCKeWQb5vwU";

const call = (entrypoint: string, minute: number, value: unknown, extra: Partial<ChainCall> = {}): ChainCall => ({
  hash: `o${entrypoint}${minute}`,
  timestamp: `2026-12-01T14:${String(minute).padStart(2, "0")}:00Z`,
  sender: ADMIN,
  amount: 0,
  entrypoint,
  value,
  ...extra,
});

const sale = [
  call("set_sale", 2, { price: "2000000", token_id: "4" }),
  call("set_sale_paused", 15, { paused: true, token_id: "4" }),
  call("set_sale", 20, { price: "3000000", token_id: "4" }),
  call("set_sale", 21, { price: "3000000", token_id: "4" }),
  call("remove_sale", 22, "4"),
  call("set_sale", 23, { price: "3000000", token_id: "4" }),
];
const collection = [
  call("register", 0, { cap: "10" }),
  call("buy", 5, { seller: SALE, quantity: "2", token_id: "4", recipient: COLLECTOR, commercial: false }, { sender: COLLECTOR, amount: 4_000_000 }),
  call("close", 59, "4"),
];
const market: MarketEvent[] = [
  { type: "list_create", priceMutez: 9_000_000, amount: 1, from: COLLECTOR, to: null, timestamp: "2026-12-01T14:40:00Z", hash: "oList", marketplace: "objktcom" },
  { type: "list_buy", priceMutez: 9_000_000, amount: 1, from: COLLECTOR, to: BUYER, timestamp: "2026-12-01T14:50:00Z", hash: "oSale", marketplace: "objktcom" },
  { type: "offer_create", priceMutez: 5_000_000, wrapped: true, amount: 1, from: BUYER, to: null, timestamp: "2026-12-01T14:55:00Z", hash: "oOffer", marketplace: "objktcom" },
];
const transfers = [
  { timestamp: "2026-12-01T14:00:00Z", from: null, to: COLLECTION, amount: 10, hash: "oregister0" },
  { timestamp: "2026-12-01T14:05:00Z", from: COLLECTION, to: COLLECTOR, amount: 2, hash: "obuy5" },
  { timestamp: "2026-12-01T14:30:00Z", from: COLLECTOR, to: FRIEND, amount: 1, hash: "oSend" },
  { timestamp: "2026-12-01T14:50:00Z", from: COLLECTOR, to: BUYER, amount: 1, hash: "oSale" },
  { timestamp: "2026-12-01T14:58:00Z", from: FRIEND, to: null, amount: 1, hash: "oBurn" },
  { timestamp: "2026-12-01T14:59:00Z", from: COLLECTION, to: null, amount: 8, hash: "oclose59" },
];
const history = (over: Partial<Parameters<typeof buildHistory>[0]> = {}) =>
  buildHistory({ collectionAddress: COLLECTION, sale, collection, transfers, market, ...over });

describe("buildHistory", () => {
  const rows = history();

  test("every event once, newest first, in words", () => {
    expect(rows.map(historyLabel)).toEqual([
      "Edition closed",
      "Burned",
      "Offer made on objkt",
      "Sold on objkt",
      "Listed on objkt",
      "Sent",
      "Listed",
      "Listing removed",
      "Listing updated",
      "Price changed",
      "Sale paused",
      "Collected ×2",
      "Listed",
      "Created",
    ]);
  });

  test("who, the price and the operation: a collect names the wallet it went to, a resale its buyer and seller", () => {
    const collected = rows.find((row) => row.event === "collected");
    expect(collected).toMatchObject({ who: COLLECTOR, quantity: 2, priceMutez: 4_000_000, hash: "obuy5", at: "2026-12-01T14:05:00Z" });
    expect(rows.find((row) => row.event === "resale-sold")).toMatchObject({ who: BUYER, other: COLLECTOR, priceMutez: 9_000_000, marketplace: "objktcom" });
    expect(rows.find((row) => row.event === "sent")).toMatchObject({ who: COLLECTOR, other: FRIEND, quantity: 1 });
    expect(rows.find((row) => row.event === "created")).toMatchObject({ who: ADMIN });
    expect(rows.find((row) => row.event === "closed")).toMatchObject({ who: ADMIN, hash: "oclose59" });
    // The hand-over (part of the purchase) and the move inside the objkt sale aren't rows of their own; offers aren't shown.
    expect(rows.filter((row) => row.hash === "oSale")).toHaveLength(1);
    expect(rows.some((row) => row.hash === "obuy5" && row.event !== "collected")).toBe(false);
    // An offer made on objkt (NFT3k), in its wrapped tez.
    expect(rows.find((row) => row.hash === "oOffer")).toMatchObject({ event: "resale-offer-made", who: BUYER, priceMutez: 5_000_000, wrapped: true });
    expect(rows.find((row) => row.event === "resale-sold")).not.toHaveProperty("wrapped");
  });

  test("the collection's own copies are never rows of their own: created at registration, handed over, destroyed by a close", () => {
    expect(rows.some((row) => row.hash === "oregister0" && row.event !== "created")).toBe(false);
    expect(rows.filter((row) => row.hash === "oclose59").map((row) => row.event)).toEqual(["closed"]);
    expect(rows.filter((row) => row.who === COLLECTION || row.other === COLLECTION)).toEqual([]);
  });

  test("a copy created with no purchase call the site reads is still collected, without a price; a purchase is never told twice", () => {
    const unexplained = { timestamp: "2026-12-01T14:35:00Z", from: null, to: FRIEND, amount: 3, hash: "oOtherMinter" };
    const found = history({ transfers: [...transfers, unexplained] });
    expect(found.filter((entry) => entry.event === "collected").map((entry) => [entry.hash, entry.who, entry.quantity, entry.priceMutez])).toEqual([
      ["oOtherMinter", FRIEND, 3, null],
      ["obuy5", COLLECTOR, 2, 4_000_000],
    ]);
  });

  test("a purchase with the commercial rights says so", () => {
    const [row] = buildHistory({
      collectionAddress: COLLECTION,
      sale: [],
      collection: [call("buy", 12, { seller: SALE, quantity: "1", token_id: "5", recipient: COLLECTOR, commercial: true }, { amount: 1_510_000_000 })],
      transfers: [],
      market: [],
    });
    expect(historyLabel(row)).toBe("Collected with commercial rights");
    expect(row.priceMutez).toBe(1_510_000_000);
  });
});

describe("marketplaces and resale", () => {
  test("names the marketplaces objkt's indexer follows", () => {
    expect(marketplaceName("objktcom")).toBe("objkt");
    expect(marketplaceName("teia")).toBe("Teia");
    expect(marketplaceName("somewhere")).toBe("somewhere");
    expect(marketplaceName(null)).toBe("a marketplace");
  });

  test("the cheapest listing, how much is listed and the cheapest few, cheapest first; nothing listed is null", () => {
    const dear = { seller: COLLECTOR, priceMutez: 9_000_000, editions: 1, marketplace: "objktcom", ask: 7 };
    const cheap = { seller: FRIEND, priceMutez: 7_000_000, editions: 3, marketplace: "objktcom" };
    expect(resaleSummary([dear, cheap])).toEqual({ lowestMutez: 7_000_000, listings: 2, editions: 4, offers: [cheap, dear] });
    // The page keeps the cheapest four.
    const many = [5, 1, 4, 2, 3].map((tez) => ({ ...cheap, priceMutez: tez * 1_000_000 }));
    expect(resaleSummary(many)?.offers.map((offer) => offer.priceMutez)).toEqual([1, 2, 3, 4].map((tez) => tez * 1_000_000));
    expect(resaleSummary(many)?.listings).toBe(5);
    expect(resaleSummary([])).toBeNull();
    expect(resaleSummary(undefined)).toBeNull();
  });
});

describe("offers (NFT3i)", () => {
  const OFFERS = "KT1Offers1111111111111111111111111111";
  const event = (tag: string, minute: number, payload: Record<string, unknown>, hash = `o${tag}${minute}`) => ({
    tag,
    payload: { token_id: "4", maker: BUYER, amount: "5000000", ...payload },
    timestamp: `2026-12-01T15:${String(minute).padStart(2, "0")}:00Z`,
    hash,
  });

  test("each offer event is a row; an accepted one is one row, the purchase or transfer inside it isn't told again", () => {
    const rows = buildHistory({
      collectionAddress: COLLECTION,
      creator: ADMIN,
      sale: [],
      collection: [
        call("buy", 30, { seller: OFFERS, quantity: "1", token_id: "4", recipient: BUYER, commercial: false }, { sender: OFFERS, amount: 5_000_000, hash: "oHeld" }),
      ],
      transfers: [
        { timestamp: "2026-12-01T15:30:00Z", from: COLLECTION, to: BUYER, amount: 1, hash: "oHeld" },
        { timestamp: "2026-12-01T15:40:00Z", from: COLLECTOR, to: FRIEND, amount: 1, hash: "oHolder" },
      ],
      market: [],
      offers: [
        event("offer_made", 1, { offer_id: "0", expiry: "2026-12-08T15:01:00Z" }),
        event("offer_withdrawn", 5, { offer_id: "0" }),
        event("offer_made", 10, { offer_id: "1", expiry: "2026-12-02T15:10:00Z" }),
        event("offer_returned", 20, { offer_id: "1" }),
        event("offer_declined", 25, { offer_id: "2", maker: FRIEND, amount: "1000000" }),
        event("offer_accepted", 30, { offer_id: "3", seller: COLLECTION, royalty: "0" }, "oHeld"),
        event("offer_accepted", 40, { offer_id: "4", maker: FRIEND, seller: COLLECTOR, royalty: "500000" }, "oHolder"),
        event("royalty_set", 0, { royalty: "1000" }),
      ],
    });
    expect(rows.map((row) => [historyLabel(row), row.who, row.other, row.priceMutez])).toEqual([
      ["Offer accepted", FRIEND, COLLECTOR, 5_000_000],
      ["Offer accepted", BUYER, ADMIN, 5_000_000],
      ["Offer declined", FRIEND, null, 1_000_000],
      ["Offer returned", BUYER, null, 5_000_000],
      ["Offer made", BUYER, null, 5_000_000],
      ["Offer withdrawn", BUYER, null, 5_000_000],
      ["Offer made", BUYER, null, 5_000_000],
    ]);
  });
});
