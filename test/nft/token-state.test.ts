import { describe, expect, test } from "vitest";
import {
  chainFactsOf,
  nftFieldsFromChain,
  parseChainEdition,
  parseChainSale,
  remainingCopies,
  storedChainState,
  tokenStatus,
  type TokenChainState,
} from "@/lib/nft/token-state";

const NOW = new Date("2026-11-28T12:00:00Z");
// Token 0's records as TzKT returned them on 2026-11-28.
const EDITION = { cap: "1", floor: "1000000", minted: "1", retired: false, mint_end: null, commercial: true, history_count: "0", commercial_floor: "2000000" };
const SALE = { end: null, price: "1000000", start: "2026-11-16T11:00:00Z", paused: false, max_per_wallet: "1" };

const state = (over: Partial<TokenChainState> = {}): TokenChainState => ({
  tokenId: 3,
  edition: parseChainEdition({ ...EDITION, minted: "0" }),
  sale: parseChainSale(SALE),
  commercialPriceMutez: null,
  salesPaused: false,
  readAt: NOW.toISOString(),
  ...over,
});

describe("chain records", () => {
  test("parse TzKT's strings into numbers", () => {
    expect(parseChainEdition(EDITION)).toEqual({
      cap: 1,
      minted: 1,
      mintEnd: null,
      floorMutez: 1_000_000,
      retired: false,
      historyCount: 0,
      commercialFloorMutez: 2_000_000,
      commercial: true,
    });
    expect(parseChainSale(SALE)).toEqual({ priceMutez: 1_000_000, start: "2026-11-16T11:00:00Z", end: null, maxPerWallet: 1, paused: false });
    expect(parseChainEdition({ ...EDITION, cap: null })?.cap).toBeNull();
  });

  test("broken records read as none", () => {
    expect(parseChainEdition(null)).toBeNull();
    expect(parseChainEdition({ ...EDITION, minted: "-1" })).toBeNull();
    expect(parseChainEdition({ ...EDITION, retired: "no" })).toBeNull();
    expect(parseChainSale({ ...SALE, start: "soon" })).toBeNull();
  });
});

describe("status", () => {
  test.each([
    ["available", state()],
    ["not-listed", state({ sale: null })],
    ["paused", state({ sale: parseChainSale({ ...SALE, paused: true }) })],
    ["paused", state({ salesPaused: true })],
    ["scheduled", state({ sale: parseChainSale({ ...SALE, start: "2026-12-01T00:00:00Z" }) })],
    ["ended", state({ sale: parseChainSale({ ...SALE, end: "2026-11-20T00:00:00Z" }) })],
    ["sold-out", state({ edition: parseChainEdition(EDITION) })],
    ["retired", state({ edition: parseChainEdition({ ...EDITION, minted: "0", retired: true }) })],
    ["retired", state({ edition: null })],
    ["ended", state({ edition: parseChainEdition({ ...EDITION, cap: null, minted: "4", mint_end: "2026-11-27T00:00:00Z" }) })],
  ])("%s", (status, value) => {
    expect(tokenStatus(value, NOW)).toBe(status);
  });

  test("the site's stored fields follow the chain", () => {
    expect(nftFieldsFromChain(state(), NOW)).toEqual({ state: "available", status: "available", price: 1, editionsTotal: 1, editionsRemaining: 1, openUntil: null });
    expect(nftFieldsFromChain(state({ sale: null }), NOW)).toMatchObject({ state: "not-listed", status: "coming-soon", price: null });
    // A paused listing can't be collected at its price, so none is shown.
    expect(nftFieldsFromChain(state({ sale: parseChainSale({ ...SALE, paused: true }) }), NOW)).toMatchObject({ state: "paused", price: null });
    expect(nftFieldsFromChain(state({ salesPaused: true }), NOW)).toMatchObject({ state: "paused", price: null });
    expect(nftFieldsFromChain(state({ sale: parseChainSale({ ...SALE, start: "2026-12-01T00:00:00Z" }) }), NOW)).toMatchObject({ state: "scheduled", price: 1 });
    expect(nftFieldsFromChain(state({ edition: parseChainEdition(EDITION) }), NOW)).toMatchObject({ status: "sold", editionsRemaining: 0 });
    expect(remainingCopies(parseChainEdition({ ...EDITION, cap: null })!)).toBeNull();
  });
});

describe("stored chain facts", () => {
  test("round-trip: what is stored reads back as the same state", () => {
    const facts = JSON.parse(JSON.stringify(chainFactsOf(state())));
    expect(storedChainState(3, facts, NOW.toISOString())).toEqual(state());
  });

  test("a record not in their shape, or older than the facts, gives nothing to work from", () => {
    const facts = JSON.parse(JSON.stringify(chainFactsOf(state())));
    expect(storedChainState(3, undefined, null)).toBeNull();
    expect(storedChainState("3", facts, null)).toBeNull();
    expect(storedChainState(3, { ...facts, salesPaused: "no" }, null)).toBeNull();
    expect(storedChainState(3, { ...facts, sale: { ...facts.sale, priceMutez: -1 } }, null)).toBeNull();
    expect(storedChainState(3, { ...facts, edition: { ...facts.edition, minted: 1.5 } }, null)).toBeNull();
    expect(storedChainState(3, { ...facts, sale: { ...facts.sale, start: "soon" } }, null)).toBeNull();
  });

  test("worked out when the page renders: a listing that starts later is scheduled, then available, with no new read", () => {
    const later = storedChainState(3, { ...chainFactsOf(state()), sale: { ...state().sale!, start: "2026-11-29T00:00:00Z" } }, null)!;
    expect(nftFieldsFromChain(later, NOW)).toMatchObject({ state: "scheduled", status: "coming-soon", price: 1 });
    expect(nftFieldsFromChain(later, new Date("2026-11-29T00:00:01Z"))).toMatchObject({ state: "available", status: "available", price: 1 });
  });

  test("all sales paused shows every listing as Paused, with no price; a listing removed shows no price and Coming soon", () => {
    expect(nftFieldsFromChain(state({ salesPaused: true }), NOW)).toMatchObject({ state: "paused", status: "coming-soon", price: null });
    expect(nftFieldsFromChain(state({ sale: null }), NOW)).toMatchObject({ state: "not-listed", status: "coming-soon", price: null });
  });
});
