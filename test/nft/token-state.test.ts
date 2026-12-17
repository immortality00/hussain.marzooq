import { describe, expect, test } from "vitest";
import {
  chainFactsOf,
  collectorCounts,
  destroyedHeldCopies,
  heldCopies,
  nftFieldsFromChain,
  parseChainEdition,
  parseChainSale,
  remainingCopies,
  storedChainState,
  tokenStatus,
  type TokenChainState,
} from "@/lib/nft/token-state";

const NOW = new Date("2026-11-28T12:00:00Z");
// A 1/1 sold with its commercial rights, as TzKT returns a v4 edition: its copy was made at registration (minted 1)
// and bought (sold 1).
const EDITION = { cap: "1", floor: "1000000", minted: "1", sold: "1", closed: false, retired: false, mint_end: null, commercial: true, history_count: "0", commercial_floor: "2000000" };
const SALE = { end: null, price: "1000000", start: "2026-11-16T11:00:00Z", paused: false, max_per_wallet: "1" };

const state = (over: Partial<TokenChainState> = {}): TokenChainState => ({
  tokenId: 3,
  edition: parseChainEdition({ ...EDITION, sold: "0" }),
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
      sold: 1,
      closed: false,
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
    expect(parseChainEdition({ ...EDITION, sold: "x" })).toBeNull();
    expect(parseChainEdition({ ...EDITION, retired: "no" })).toBeNull();
    // An edition from before v4 (no sold, no closed) isn't one the site can read.
    const older: Record<string, unknown> = { ...EDITION };
    delete older.sold;
    delete older.closed;
    expect(parseChainEdition(older)).toBeNull();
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
    ["retired", state({ edition: parseChainEdition({ ...EDITION, sold: "0", retired: true }) })],
    ["retired", state({ edition: null })],
    ["ended", state({ edition: parseChainEdition({ ...EDITION, cap: null, minted: "4", sold: "4", mint_end: "2026-11-27T00:00:00Z" }) })],
    // Closed before selling out: it has ended, whatever its listing says.
    ["ended", state({ edition: parseChainEdition({ ...EDITION, cap: "10", minted: "10", sold: "3", closed: true }) })],
    ["ended", state({ edition: parseChainEdition({ ...EDITION, cap: null, minted: "1", sold: "0", closed: true, mint_end: "2026-12-30T00:00:00Z" }) })],
    // Sold out, then closed: still sold out.
    ["sold-out", state({ edition: parseChainEdition({ ...EDITION, closed: true }) })],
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
    expect(nftFieldsFromChain(state({ edition: parseChainEdition({ ...EDITION, cap: "10", minted: "10", sold: "3", closed: true }) }), NOW)).toMatchObject({
      state: "ended",
      status: "sold",
      price: null,
      editionsRemaining: 0,
    });
  });
});

describe("copies held by the collection", () => {
  const edition = (over: Record<string, unknown>) => parseChainEdition({ ...EDITION, commercial: false, commercial_floor: null, ...over })!;

  test("follow from the edition: unsold copies until a close or a retirement destroys them", () => {
    expect(heldCopies(edition({ cap: "10", minted: "10", sold: "3" }))).toBe(7);
    expect(remainingCopies(edition({ cap: "10", minted: "10", sold: "3" }))).toBe(7);
    expect(heldCopies(edition({ cap: "1", minted: "1", sold: "0" }))).toBe(1);
    // An open edition holds one copy until its first purchase, then creates copies for each buyer.
    expect(heldCopies(edition({ cap: null, minted: "1", sold: "0" }))).toBe(1);
    expect(heldCopies(edition({ cap: null, minted: "5", sold: "5" }))).toBe(0);
    expect(heldCopies(edition({ cap: "10", minted: "10", sold: "3", closed: true }))).toBe(0);
    expect(remainingCopies(edition({ cap: "10", minted: "10", sold: "3", closed: true }))).toBe(0);
    expect(destroyedHeldCopies(edition({ cap: "10", minted: "10", sold: "3", closed: true }))).toBe(7);
    expect(destroyedHeldCopies(edition({ cap: "10", minted: "10", sold: "0", retired: true }))).toBe(10);
    expect(destroyedHeldCopies(edition({ cap: "10", minted: "10", sold: "3" }))).toBe(0);
  });

  test("TzKT's counts as collectors: never the collection, never the copies a close destroyed", () => {
    // 3 sold to 2 wallets, 7 still held: TzKT counts the collection among 3 holders.
    expect(collectorCounts(edition({ cap: "10", minted: "10", sold: "3" }), { holders: 3, burned: 0 })).toEqual({ holders: 2, burned: 0 });
    // Closed: the 7 held copies were burned, and a collector burned 1 of theirs.
    expect(collectorCounts(edition({ cap: "10", minted: "10", sold: "3", closed: true }), { holders: 2, burned: 8 })).toEqual({ holders: 2, burned: 1 });
    // Sold out: nothing held.
    expect(collectorCounts(edition({ cap: "2", minted: "2", sold: "2" }), { holders: 1, burned: 1 })).toEqual({ holders: 1, burned: 1 });
    // Just registered: only the collection holds it.
    expect(collectorCounts(edition({ cap: "1", minted: "1", sold: "0" }), { holders: 1, burned: 0 })).toEqual({ holders: 0, burned: 0 });
    expect(collectorCounts(null, { holders: 2, burned: 1 })).toEqual({ holders: 2, burned: 1 });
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
    expect(storedChainState(3, { ...facts, edition: { ...facts.edition, sold: undefined } }, null)).toBeNull();
    expect(storedChainState(3, { ...facts, edition: { ...facts.edition, closed: "no" } }, null)).toBeNull();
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
