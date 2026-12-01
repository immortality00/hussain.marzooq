import { describe, expect, test } from "vitest";
import { buildHistory, historyLabel, marketplaceName, resaleSummary, type ChainCall, type MarketEvent } from "@/lib/nft/history";

// Built from the Gate 2 test on Shadownet (2026-12-01): token #4 registered, listed at 2 tez, two copies bought for
// 4 tez, the sale paused; then a collector sends one, lists the other on objkt and sells it.

const ADMIN = "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP";
const COLLECTOR = "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq";
const FRIEND = "tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb";
const BUYER = "tz2HVjeefNcwarykgchJcf296DSsUyBCApHD";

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
  call("buy", 5, { quantity: "2", token_id: "4", recipient: COLLECTOR, commercial: false }, { sender: COLLECTOR, amount: 4_000_000 }),
  call("set_sale_paused", 15, { paused: true, token_id: "4" }),
  call("set_sale", 20, { price: "3000000", token_id: "4" }),
  call("set_sale", 21, { price: "3000000", token_id: "4" }),
  call("remove_sale", 22, "4"),
  call("set_sale", 23, { price: "3000000", token_id: "4" }),
];
const collection = [call("register", 0, { cap: "10" })];
const market: MarketEvent[] = [
  { type: "list_create", priceMutez: 9_000_000, amount: 1, from: COLLECTOR, to: null, timestamp: "2026-12-01T14:40:00Z", hash: "oList", marketplace: "objktcom" },
  { type: "list_buy", priceMutez: 9_000_000, amount: 1, from: COLLECTOR, to: BUYER, timestamp: "2026-12-01T14:50:00Z", hash: "oSale", marketplace: "objktcom" },
  { type: "offer_create", priceMutez: 1, amount: 1, from: BUYER, to: null, timestamp: "2026-12-01T14:55:00Z", hash: "oOffer", marketplace: "objktcom" },
];
const transfers = [
  { timestamp: "2026-12-01T14:05:00Z", from: null, to: COLLECTOR, amount: 2, hash: "obuy5" },
  { timestamp: "2026-12-01T14:30:00Z", from: COLLECTOR, to: FRIEND, amount: 1, hash: "oSend" },
  { timestamp: "2026-12-01T14:50:00Z", from: COLLECTOR, to: BUYER, amount: 1, hash: "oSale" },
  { timestamp: "2026-12-01T14:58:00Z", from: FRIEND, to: null, amount: 1, hash: "oBurn" },
];

describe("buildHistory", () => {
  const rows = buildHistory({ sale, collection, transfers, market });

  test("every event once, newest first, in words", () => {
    expect(rows.map(historyLabel)).toEqual([
      "Burned",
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
    // The mint (part of the purchase) and the move inside the objkt sale aren't rows of their own; offers aren't shown.
    expect(rows.filter((row) => row.hash === "oSale")).toHaveLength(1);
    expect(rows.some((row) => row.hash === "obuy5" && row.event !== "collected")).toBe(false);
    expect(rows.some((row) => row.hash === "oOffer")).toBe(false);
  });

  test("a purchase with the commercial rights says so", () => {
    const [row] = buildHistory({
      sale: [call("buy", 12, { quantity: "1", token_id: "5", recipient: COLLECTOR, commercial: true }, { amount: 1_510_000_000 })],
      collection: [],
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

  test("the cheapest listing and how much is listed; nothing listed is null", () => {
    expect(
      resaleSummary([
        { seller: COLLECTOR, priceMutez: 9_000_000, editions: 1, marketplace: "objktcom" },
        { seller: FRIEND, priceMutez: 7_000_000, editions: 3, marketplace: "objktcom" },
      ])
    ).toEqual({ lowestMutez: 7_000_000, listings: 2, editions: 4 });
    expect(resaleSummary([])).toBeNull();
    expect(resaleSummary(undefined)).toBeNull();
  });
});
