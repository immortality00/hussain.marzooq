// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import type { ContractCall } from "@/lib/nft/contract-calls";
import { CART_LIMIT } from "@/lib/nft/cart";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";

// The cart's checkout: the listings re-read (a change is marked and nothing is sent), the wallet (a remembered one
// shown first), the contracts asked first (a refused artwork named), one approval holding every purchase, then
// TzKT's confirmation and the bought artworks out of the cart. The wallet and the site are stand-ins.

const BUYER = "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq";
const ADMIN = "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP";
const HASH = `oo${"A".repeat(49)}`;
const NOW = Date.parse("2026-12-11T12:00:00Z");

const { site, wallet, kept } = vi.hoisted(() => ({
  kept: [] as string[],
  site: { reads: [] as unknown[], follow: null as unknown, asked: [] as string[][] },
  wallet: { remembered: null as string | null, next: "", sent: [] as ContractCall[][], sendError: null as unknown, gone: 0, connects: 0 },
}));

vi.mock("@/lib/client/nft-public-api", () => ({
  readCart: async (ids: string[]) => {
    site.asked.push(ids);
    return site.reads.shift();
  },
  followCart: async (_ids: string[], _hash: string, options?: { onPending?: (head: number | null) => void }) => {
    options?.onPending?.(6_166_000);
    return site.follow;
  },
}));
vi.mock("@/lib/client/collector-wallet", () => ({ readCollector: () => null, rememberCollector: (address: string) => kept.push(address) }));
vi.mock("@/lib/client/tezos-wallet", () => ({
  onWalletAccount: () => {},
  onWaitingApp: () => {},
  hasStoredWallet: () => Boolean(wallet.remembered),
  activeWalletAddress: async () => wallet.remembered,
  connectWallet: async () => {
    wallet.connects += 1;
    return wallet.next;
  },
  disconnectWallet: async () => {
    wallet.remembered = null;
  },
  sendCalls: async (calls: ContractCall[] | ((sender: string) => ContractCall[])) => {
    if (wallet.gone > 0) {
      wallet.gone -= 1;
      throw new (await import("@/lib/nft/contract-errors")).WalletGone();
    }
    if (wallet.sendError) throw wallet.sendError;
    wallet.sent.push(typeof calls === "function" ? calls(wallet.remembered ?? wallet.next) : calls);
    return { hash: HASH, confirmed: async () => {} };
  },
}));

const id = (tokenId: number) => `64b0000000000000000000${String(tokenId).padStart(2, "0")}`;

function artwork(tokenId: number, over: { priceMutez?: number; sold?: number; cap?: number; commercialPriceMutez?: number | null } = {}): PublicNftItem {
  const { priceMutez = 2_000_000, sold = 0, cap = 10, commercialPriceMutez = null } = over;
  return {
    id: id(tokenId),
    title: `Edition ${tokenId}`,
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
    href: `/nft/edition-${tokenId}`,
    play: null,
    nft: { price: priceMutez / 1e6, currency: "XTZ", editionType: cap === 1 ? "1/1" : "limited", editionsTotal: cap, editionsRemaining: cap - sold, openUntil: null, status: "available", marketplaceUrl: null },
    token: {
      network: "Tezos · Shadownet",
      contract: TEZOS_CONTRACTS.collection,
      contractUrl: "",
      tokenId,
      tokenUrl: "",
      objktUrl: "",
      metadataUrl: null,
      licenceName: null,
      licenceUrl: null,
      royaltyPercent: 10,
      commercialRights: commercialPriceMutez ? "offered" : null,
      free: false,
      state: "available",
      history: [],
      collectHere: true,
      readAt: new Date(NOW).toISOString(),
      priceMutez,
      holders: 0,
      burned: 0,
      resale: null,
      marketOffers: [],
      facts: {
        edition: { cap, minted: cap, sold, closed: false, mintEnd: null, floorMutez: 1_000_000, retired: false, historyCount: 0, commercialFloorMutez: commercialPriceMutez ? 1_000_000 : null, commercial: false },
        sale: { priceMutez, start: "2026-12-11T10:00:00Z", end: null, maxPerWallet: 3, paused: false },
        commercialPriceMutez,
        salesPaused: false,
      },
    },
  };
}

const page = (...items: PublicNftItem[]) => new Map(items.map((item) => [item.id, item]));

async function setUp() {
  vi.resetModules();
  const { useCartStore } = await import("@/components/nft/collect/cart/useCartStore");
  const fresh: PublicNftItem[] = [];
  const collected: string[] = [];
  const store = renderHook(() => useCartStore((next) => fresh.push(next), (buyer) => collected.push(buyer)));
  return { store, fresh, collected };
}

beforeEach(() => {
  vi.spyOn(Date, "now").mockReturnValue(NOW);
  window.localStorage.clear();
  Object.assign(site, { reads: [], follow: null, asked: [] });
  kept.length = 0;
  Object.assign(wallet, { remembered: null, next: BUYER, sent: [], sendError: null, gone: 0, connects: 0 });
});

describe("useCartStore", () => {
  test("three artworks, one with its commercial rights: one approval, each purchase at its exact amount, then the cart empties", async () => {
    const four = artwork(4);
    const five = artwork(5, { cap: 1, commercialPriceMutez: 500_000_000, priceMutez: 5_000_000 });
    const six = artwork(6, { priceMutez: 1 });
    site.reads = [{ state: "read", items: [four, five, six], missing: [] }];
    site.follow = { state: "confirmed", items: [artwork(4, { sold: 2 }), artwork(5, { cap: 1, sold: 1 }), artwork(6, { sold: 1 })] };
    const { store, fresh, collected } = await setUp();
    act(() => {
      store.result.current.add({ id: id(4), quantity: 2, commercial: false });
      store.result.current.add({ id: id(5), quantity: 1, commercial: true });
      store.result.current.add({ id: id(6), quantity: 1, commercial: false });
    });
    expect(store.result.current.count).toBe(3);

    await act(() => store.result.current.checkout(page(four, five, six)));
    expect(site.asked).toEqual([[id(4), id(5), id(6)]]);
    expect(wallet.sent).toEqual([
      [
        { contract: TEZOS_CONTRACTS.collection, entrypoint: "buy", args: { seller: TEZOS_CONTRACTS.sale, token_id: "4", quantity: "2", recipient: BUYER, commercial: false }, amountMutez: 4_000_000 },
        { contract: TEZOS_CONTRACTS.collection, entrypoint: "buy", args: { seller: TEZOS_CONTRACTS.sale, token_id: "5", quantity: "1", recipient: BUYER, commercial: true }, amountMutez: 505_000_000 },
        { contract: TEZOS_CONTRACTS.collection, entrypoint: "buy", args: { seller: TEZOS_CONTRACTS.sale, token_id: "6", quantity: "1", recipient: BUYER, commercial: false }, amountMutez: 1 },
      ],
    ]);
    expect(store.result.current.phase).toEqual({
      kind: "done",
      hash: HASH,
      bought: [
        { id: id(4), title: "Edition 4", href: "/nft/edition-4" },
        { id: id(5), title: "Edition 5", href: "/nft/edition-5" },
        { id: id(6), title: "Edition 6", href: "/nft/edition-6" },
      ],
    });
    expect(store.result.current.count).toBe(0);
    expect(fresh).toHaveLength(6);
    expect(collected).toEqual([BUYER]);
    expect(kept).toEqual([BUYER, BUYER]);
  });

  test("an artwork sold out on the chain since the page showed it: marked, and nothing reaches a wallet", async () => {
    const four = artwork(4);
    const five = artwork(5);
    site.reads = [{ state: "read", items: [four, artwork(5, { sold: 10 })], missing: [] }];
    const { store } = await setUp();
    act(() => {
      store.result.current.add({ id: id(4), quantity: 1, commercial: false });
      store.result.current.add({ id: id(5), quantity: 1, commercial: false });
    });
    await act(() => store.result.current.checkout(page(four, five)));
    expect(store.result.current.phase).toEqual({ kind: "changed" });
    expect(store.result.current.notes).toEqual({ [id(5)]: "Sold out." });
    expect(wallet.sent).toEqual([]);
    expect(store.result.current.count).toBe(2);
  });

  test("a price moved, or an artwork gone from the site: the same", async () => {
    const four = artwork(4);
    const five = artwork(5);
    site.reads = [{ state: "read", items: [artwork(4, { priceMutez: 3_000_000 })], missing: [id(5)] }];
    const { store } = await setUp();
    act(() => {
      store.result.current.add({ id: id(4), quantity: 1, commercial: false });
      store.result.current.add({ id: id(5), quantity: 1, commercial: false });
    });
    await act(() => store.result.current.checkout(page(four, five)));
    expect(store.result.current.notes).toEqual({ [id(4)]: "The price is now 3 XTZ.", [id(5)]: "This artwork is no longer available." });
    expect(wallet.sent).toEqual([]);
  });

  test("a line the page already knows can't be bought stays in the cart, out of the checkout", async () => {
    const four = artwork(4);
    const soldOut = artwork(5, { sold: 10 });
    site.reads = [{ state: "read", items: [four], missing: [] }];
    site.follow = { state: "confirmed", items: [artwork(4, { sold: 1 })] };
    const { store } = await setUp();
    act(() => {
      store.result.current.add({ id: id(4), quantity: 1, commercial: false });
      store.result.current.add({ id: id(5), quantity: 1, commercial: false });
    });
    await act(() => store.result.current.checkout(page(four, soldOut)));
    expect(site.asked).toEqual([[id(4)]]);
    expect(wallet.sent[0]).toHaveLength(1);
    expect(store.result.current.lines.map((line) => line.id)).toEqual([id(5)]);
  });

  test("the contracts would refuse one artwork: it's named and marked, nothing is bought", async () => {
    const four = artwork(4);
    const five = artwork(5);
    site.reads = [{ state: "read", items: [four, five], missing: [] }];
    wallet.sendError = {
      name: "TezosOperationError",
      message: "(temporary) proto.024.michelson_v1.script_rejected",
      errors: [{ id: "proto.024.michelson_v1.script_rejected", with: { string: "EDITION_FULL" } }],
      operationsWithResults: [
        { kind: "transaction", metadata: { operation_result: { status: "backtracked" } } },
        { kind: "transaction", metadata: { operation_result: { status: "backtracked" }, internal_operation_results: [{ result: { status: "failed" } }] } },
      ],
    };
    const { store } = await setUp();
    act(() => {
      store.result.current.add({ id: id(4), quantity: 1, commercial: false });
      store.result.current.add({ id: id(5), quantity: 1, commercial: false });
    });
    await act(() => store.result.current.checkout(page(four, five)));
    expect(store.result.current.phase).toEqual({ kind: "error", text: "Not bought: “Edition 5”: Sold out." });
    expect(store.result.current.notes).toEqual({ [id(5)]: "Sold out." });
    expect(store.result.current.count).toBe(2);
    // A refusal is no lost connection: the wallet isn't asked to connect again.
    expect(wallet.connects).toBe(1);
  });

  test("a wallet remembered from an earlier visit is shown before anything is sent with it", async () => {
    wallet.remembered = ADMIN;
    const four = artwork(4);
    site.reads = [{ state: "read", items: [four], missing: [] }];
    site.follow = { state: "confirmed", items: [four] };
    const { store } = await setUp();
    act(() => store.result.current.add({ id: id(4), quantity: 1, commercial: false }));
    await act(() => store.result.current.checkout(page(four)));
    expect(store.result.current.phase).toEqual({ kind: "choose-wallet", address: ADMIN });
    expect(wallet.sent).toEqual([]);
    await act(() => store.result.current.continueWith(false));
    expect(wallet.sent[0][0].args).toMatchObject({ recipient: ADMIN });
    expect(store.result.current.phase.kind).toBe("done");
  });

  test("the wallet's connection turns out to be gone: asked to connect again, and the purchase goes on with that wallet", async () => {
    wallet.remembered = ADMIN;
    wallet.gone = 1;
    const four = artwork(4);
    site.reads = [{ state: "read", items: [four], missing: [] }];
    site.follow = { state: "confirmed", items: [artwork(4, { sold: 1 })] };
    const { store } = await setUp();
    act(() => store.result.current.add({ id: id(4), quantity: 1, commercial: false }));
    await act(() => store.result.current.checkout(page(four)));
    await act(() => store.result.current.continueWith(false));
    expect(wallet.connects).toBe(1);
    expect(wallet.sent).toHaveLength(1);
    expect(wallet.sent[0][0].args).toMatchObject({ recipient: BUYER });
    expect(kept).toEqual([BUYER]);
    expect(store.result.current.phase.kind).toBe("done");
    expect(store.result.current.count).toBe(0);
  });

  test("gone again right after: said in words, never asked in a loop, and the cart is kept", async () => {
    wallet.gone = 2;
    const four = artwork(4);
    site.reads = [{ state: "read", items: [four], missing: [] }];
    const { store } = await setUp();
    act(() => store.result.current.add({ id: id(4), quantity: 1, commercial: false }));
    await act(() => store.result.current.checkout(page(four)));
    expect(store.result.current.phase).toEqual({ kind: "error", text: "Not bought: Connect your wallet again." });
    expect(wallet.sent).toEqual([]);
    expect(store.result.current.count).toBe(1);
  });

  test("a full cart takes nothing new and opens to say so; the card's Buy opens it", async () => {
    const { store } = await setUp();
    act(() => {
      for (let n = 0; n < CART_LIMIT; n += 1) store.result.current.add({ id: id(n), quantity: 1, commercial: false });
    });
    act(() => store.result.current.add({ id: id(50), quantity: 1, commercial: false }));
    expect(store.result.current.count).toBe(CART_LIMIT);
    expect(store.result.current).toMatchObject({ full: true, open: true });
    act(() => store.result.current.closeWindow());
    act(() => store.result.current.buyNow({ id: id(1), quantity: 1, commercial: false }));
    expect(store.result.current).toMatchObject({ open: true, full: false, count: CART_LIMIT });
  });

  test("kept in this browser under the collection's address, never with a price", async () => {
    const { store } = await setUp();
    act(() => store.result.current.add({ id: id(4), quantity: 2, commercial: false }));
    expect(JSON.parse(window.localStorage.getItem(`hm.nft.cart.${TEZOS_CONTRACTS.collection}`)!)).toEqual([
      { id: id(4), quantity: 2, commercial: false },
    ]);
    act(() => store.result.current.remove(id(4)));
    expect(window.localStorage.getItem(`hm.nft.cart.${TEZOS_CONTRACTS.collection}`)).toBeNull();
  });
});
