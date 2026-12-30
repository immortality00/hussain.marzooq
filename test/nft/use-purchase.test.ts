// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import type { ContractCall } from "@/lib/nft/contract-calls";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";

// The NFT page's purchases (one at a time, kept above the window): re-read the sale, the wallet (a remembered one
// shown first), ask the contract, one approval, then TzKT's confirmation. The wallet and the site are stand-ins.

const BUYER = "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq";
const ADMIN = "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP";
const HASH = `oo${"A".repeat(49)}`;

const { site, wallet, kept, Refused } = vi.hoisted(() => ({
  /** The site's refusal of a collector's listing, carrying the artwork as it now holds it (ListingRefused). */
  Refused: class extends Error {
    constructor(
      message: string,
      readonly item: unknown
    ) {
      super(message);
    }
  },
  kept: [] as string[],
  site: {
    reads: [] as unknown[],
    follow: null as unknown,
    readError: null as Error | null,
    hold: null as Promise<void> | null,
    /** A collector's listing as the site reads it from objkt's marketplace (NFT3h), or why it won't buy it. */
    ask: null as unknown,
    askError: null as Error | null,
  },
  wallet: {
    remembered: null as string | null,
    next: "",
    sent: [] as ContractCall[][],
    sendError: null as unknown,
    confirmError: null as unknown,
    disconnects: 0,
  },
}));

vi.mock("@/lib/client/nft-public-api", () => ({
  readListing: async () => {
    if (site.hold) await site.hold;
    if (site.readError) throw site.readError;
    return site.reads.shift();
  },
  readResaleAsk: async () => {
    if (site.hold) await site.hold;
    if (site.askError) throw site.askError;
    return site.ask;
  },
  ListingRefused: Refused,
  // A look before the purchase lands reports the latest block.
  followOperation: async (_id: string, _hash: string, options?: { onPending?: (head: number | null) => void }) => {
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
  connectWallet: async () => wallet.next,
  disconnectWallet: async () => {
    wallet.disconnects += 1;
    wallet.remembered = null;
  },
  sendCalls: async (calls: ContractCall[] | ((sender: string) => ContractCall[])) => {
    if (wallet.sendError) throw wallet.sendError;
    wallet.sent.push(typeof calls === "function" ? calls(wallet.remembered ?? wallet.next) : calls);
    return {
      hash: HASH,
      confirmed: async () => {
        if (wallet.confirmError) throw wallet.confirmError;
      },
    };
  },
}));

const NOW = Date.parse("2026-11-30T12:00:00Z");

function artwork(over: { priceMutez?: number; sold?: number; commercialPriceMutez?: number | null; cap?: number } = {}): PublicNftItem {
  const { priceMutez = 2_500_000, sold = 2, commercialPriceMutez = null, cap = 10 } = over;
  return {
    id: "64b000000000000000000001",
    title: "Edition",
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
    href: "/nft/edition",
    play: null,
    nft: { price: priceMutez / 1e6, currency: "XTZ", editionType: cap === 1 ? "1/1" : "limited", editionsTotal: cap, editionsRemaining: cap - sold, openUntil: null, status: "available", marketplaceUrl: null },
    token: {
      network: "Tezos · Shadownet",
      contract: TEZOS_CONTRACTS.collection,
      contractUrl: "",
      tokenId: 4,
      tokenUrl: "",
      objktUrl: "https://shadownet.objkt.com/tokens/x/4",
      metadataUrl: null,
      licenceName: null,
      licenceUrl: null,
      royaltyPercent: 10,
      commercialRights: null,
      free: false,
      state: "available",
      history: [],
      collectHere: true,
      readAt: new Date(NOW).toISOString(),
      priceMutez,
      holders: 2,
      burned: 0,
      resale: null,
      marketOffers: [],
      facts: {
        edition: { cap, minted: cap, sold, closed: false, mintEnd: null, floorMutez: 1_000_000, retired: false, historyCount: 0, commercialFloorMutez: commercialPriceMutez ? 1_000_000 : null, commercial: false },
        sale: { priceMutez, start: "2026-11-30T10:00:00Z", end: null, maxPerWallet: 3, paused: false },
        commercialPriceMutez,
        salesPaused: false,
      },
    },
  };
}

async function setUp(item = artwork()) {
  vi.resetModules();
  const { usePurchaseStore } = await import("@/components/nft/collect/usePurchase");
  const { itemTerms } = await import("@/components/nft/collect/terms");
  const fresh: PublicNftItem[] = [];
  const collected: string[] = [];
  const store = renderHook(() => usePurchaseStore((next) => fresh.push(next), (buyer) => collected.push(buyer)));
  // The store as one artwork's panel uses it: its own phase, and its calls with the artwork filled in.
  const hook = {
    result: {
      get current() {
        const now = store.result.current;
        return {
          phase: now.phaseOf(item.id),
          start: (what: Parameters<typeof now.start>[1], seen: Parameters<typeof now.start>[2]) => now.start(item, what, seen),
          continueWith: now.continueWith,
          store: now,
        };
      },
    },
  };
  return { hook, fresh, collected, seen: itemTerms(item, NOW)! };
}

const line = { tokenId: 4, quantity: 2, commercial: false };

beforeEach(() => {
  vi.spyOn(Date, "now").mockReturnValue(NOW);
  Object.assign(site, {
    reads: [{ state: "read", item: artwork() }],
    follow: { state: "confirmed", item: artwork({ sold: 4 }) },
    readError: null,
    hold: null,
    ask: { id: 289, tokenId: 4, seller: ADMIN, priceMutez: 3_000_000, editions: 2 },
    askError: null,
  });
  kept.length = 0;
  Object.assign(wallet, { remembered: null, next: BUYER, sent: [], sendError: null, confirmError: null, disconnects: 0 });
});

describe("usePurchaseStore", () => {
  test("a first purchase: the wallet's window, one call for the exact total, the copies to the buyer, then done", async () => {
    const { hook, fresh, collected, seen } = await setUp();
    await act(() => hook.result.current.start({ kind: "copy", line }, seen));
    expect(wallet.sent).toEqual([
      [
        {
          contract: TEZOS_CONTRACTS.collection,
          entrypoint: "buy",
          args: { seller: TEZOS_CONTRACTS.sale, token_id: "4", quantity: "2", recipient: BUYER, commercial: false },
          amountMutez: 5_000_000,
        },
      ],
    ]);
    expect(hook.result.current.phase).toEqual({ kind: "done", hash: HASH, text: "Collected. It's in your wallet." });
    // The page gets the artwork as the chain holds it: before the purchase, and after.
    expect(fresh.map((item) => item.token?.facts?.edition?.sold)).toEqual([2, 4]);
    // The buying wallet is remembered (its address only) and its copies are read again.
    expect(kept).toEqual([BUYER, BUYER]);
    expect(collected).toEqual([BUYER]);
  });

  test("while one artwork's purchase runs it shows its step; another artwork's Buy waits", async () => {
    let release = () => {};
    site.hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { hook, seen } = await setUp();
    let started: Promise<void> | undefined;
    act(() => {
      started = hook.result.current.start({ kind: "copy", line }, seen);
    });
    expect(hook.result.current.phase).toMatchObject({ kind: "busy", step: "check", head: null });
    expect(hook.result.current.store.busyElsewhere("64b0000000000000000000ff")).toBe(true);
    expect(hook.result.current.store.busyElsewhere("64b000000000000000000001")).toBe(false);
    expect(hook.result.current.store.phaseOf("64b0000000000000000000ff")).toEqual({ kind: "idle" });
    await act(async () => {
      release();
      await started;
    });
    expect(hook.result.current.phase.kind).toBe("done");
  });

  test("the price moved since the page showed it: said, and nothing is sent", async () => {
    site.reads = [{ state: "read", item: artwork({ priceMutez: 3_000_000 }) }];
    const { hook, seen } = await setUp();
    await act(() => hook.result.current.start({ kind: "copy", line }, seen));
    expect(hook.result.current.phase).toEqual({ kind: "note", text: "The price is now 3 XTZ." });
    expect(wallet.sent).toEqual([]);
  });

  test("a wallet remembered from an earlier visit is shown before anything is sent with it", async () => {
    wallet.remembered = ADMIN;
    const { hook, seen } = await setUp();
    await act(() => hook.result.current.start({ kind: "copy", line }, seen));
    expect(hook.result.current.phase).toMatchObject({ kind: "choose-wallet", address: ADMIN });
    expect(wallet.sent).toEqual([]);

    // Another wallet: the remembered one is let go, the collector picks theirs, and the purchase goes on with it.
    await act(() => hook.result.current.continueWith(true));
    expect(wallet.disconnects).toBe(1);
    expect(wallet.sent[0][0].args).toMatchObject({ recipient: BUYER });
    expect(hook.result.current.phase.kind).toBe("done");
  });

  test("going on with the remembered wallet buys with it", async () => {
    wallet.remembered = ADMIN;
    const { hook, seen } = await setUp();
    await act(() => hook.result.current.start({ kind: "copy", line }, seen));
    await act(() => hook.result.current.continueWith(false));
    expect(wallet.sent[0][0].args).toMatchObject({ recipient: ADMIN });
  });

  test("cancelled in the wallet: back to where it was, no message", async () => {
    wallet.sendError = Object.assign(new Error("The action was aborted by the user."), { name: "AbortedBeaconError" });
    const { hook, seen } = await setUp();
    await act(() => hook.result.current.start({ kind: "copy", line }, seen));
    expect(hook.result.current.phase).toEqual({ kind: "idle" });
  });

  test("the contract refuses it before the wallet opens: said in a collector's words", async () => {
    wallet.sendError = Object.assign(new Error("(temporary) proto.michelson_v1.script_rejected"), {
      name: "TezosOperationError",
      errors: [{ id: "proto.023-PtSeouLo.michelson_v1.script_rejected", with: { string: "EDITION_FULL" } }],
    });
    const { hook, seen } = await setUp();
    await act(() => hook.result.current.start({ kind: "copy", line }, seen));
    expect(hook.result.current.phase).toEqual({ kind: "error", text: "Not bought: Sold out." });
  });

  test("the node confirmed it but TzKT hasn't shown it yet: sent, with the operation", async () => {
    site.follow = { state: "timeout" };
    const { hook, seen } = await setUp();
    await act(() => hook.result.current.start({ kind: "copy", line }, seen));
    expect(hook.result.current.phase).toEqual({ kind: "slow", hash: HASH });
  });

  test("TzKT shows it refused (the group is all-or-nothing): only the fee was spent", async () => {
    site.follow = { state: "failed" };
    const { hook, seen } = await setUp();
    await act(() => hook.result.current.start({ kind: "copy", line }, seen));
    expect(hook.result.current.phase).toEqual({ kind: "error", text: "Not bought: the chain refused it. Only the network fee was spent." });
  });

  test("the site can't read the sale: said, nothing sent", async () => {
    site.readError = new Error("Too many requests. Try again in a few minutes.");
    const { hook, seen } = await setUp();
    await act(() => hook.result.current.start({ kind: "copy", line }, seen));
    expect(hook.result.current.phase).toEqual({ kind: "error", text: "Not bought: Too many requests. Try again in a few minutes." });
    expect(wallet.sent).toEqual([]);
  });

  test("a 1/1 with its commercial rights, and later the rights alone for its holder", async () => {
    const offered = artwork({ cap: 1, sold: 0, commercialPriceMutez: 5_000_000 });
    site.reads = [{ state: "read", item: offered }];
    const first = await setUp(offered);
    await act(() => first.hook.result.current.start({ kind: "copy", line: { tokenId: 4, quantity: 1, commercial: true } }, first.seen));
    expect(wallet.sent[0][0]).toMatchObject({ args: { commercial: true, quantity: "1" }, amountMutez: 7_500_000 });
    expect(first.hook.result.current.phase).toMatchObject({ kind: "done", text: "Collected, with its commercial rights." });

    const sold = artwork({ cap: 1, sold: 1, commercialPriceMutez: 5_000_000 });
    site.reads = [{ state: "read", item: sold }];
    wallet.sent = [];
    const later = await setUp(sold);
    await act(() => later.hook.result.current.start({ kind: "rights" }, later.seen));
    expect(wallet.sent[0]).toEqual([{ contract: TEZOS_CONTRACTS.sale, entrypoint: "buy_commercial_rights", args: "4", amountMutez: 5_000_000 }]);
    expect(later.hook.result.current.phase).toMatchObject({ kind: "done", text: "The commercial rights are yours." });
  });

  describe("a collector's listing on objkt (NFT3h)", () => {
    const listing = { seller: ADMIN, priceMutez: 3_000_000, editions: 2, marketplace: "objktcom", ask: 289 };

    test("re-read, then one call to objkt's marketplace for exactly the price × copies, the payout contract as referrer", async () => {
      const { hook, fresh, collected } = await setUp();
      await act(() => hook.result.current.store.buyResale(artwork(), listing, 2));
      expect(wallet.sent).toEqual([
        [
          {
            contract: TEZOS_CONTRACTS.objktMarketplace,
            entrypoint: "fulfill_ask",
            args: { ask_id: "289", amount: "2", proxy_for: null, condition_extra: null, referrers: { [TEZOS_CONTRACTS.payout]: "10000" } },
            amountMutez: 6_000_000,
          },
        ],
      ]);
      expect(hook.result.current.phase).toEqual({ kind: "done", hash: HASH, text: "Collected. It's in your wallet." });
      expect(fresh).toHaveLength(1);
      expect(collected).toEqual([BUYER]);
    });

    test("its progress names the listing", async () => {
      let release = () => {};
      site.hold = new Promise<void>((resolve) => {
        release = resolve;
      });
      const { hook } = await setUp();
      let started: Promise<void> | undefined;
      act(() => {
        started = hook.result.current.store.buyResale(artwork(), listing, 1);
      });
      expect(hook.result.current.phase).toMatchObject({ kind: "busy", step: "check", resale: true });
      await act(async () => {
        release();
        await started;
      });
      expect(hook.result.current.phase.kind).toBe("done");
    });

    test("a new price or fewer copies: said, and nothing is sent", async () => {
      site.ask = { id: 289, tokenId: 4, seller: ADMIN, priceMutez: 3_500_000, editions: 2 };
      const { hook } = await setUp();
      await act(() => hook.result.current.store.buyResale(artwork(), listing, 1));
      expect(hook.result.current.phase).toEqual({ kind: "note", text: "The listing's price is now 3.5 XTZ." });

      site.ask = { id: 289, tokenId: 4, seller: ADMIN, priceMutez: 3_000_000, editions: 1 };
      await act(() => hook.result.current.store.buyResale(artwork(), listing, 2));
      expect(hook.result.current.phase).toEqual({ kind: "note", text: "Only 1 copy is left in this listing." });
      expect(wallet.sent).toEqual([]);
    });

    test("refused by the site or the marketplace: said in a buyer's words", async () => {
      site.askError = new Error("This listing has sold or been taken down.");
      const { hook } = await setUp();
      await act(() => hook.result.current.store.buyResale(artwork(), listing, 1));
      expect(hook.result.current.phase).toEqual({ kind: "error", text: "Not bought: This listing has sold or been taken down." });

      site.askError = null;
      wallet.sendError = Object.assign(new Error("(temporary) proto.michelson_v1.script_rejected"), {
        name: "TezosOperationError",
        errors: [{ id: "proto.023-PtSeouLo.michelson_v1.script_rejected", with: { string: "FA2_NOT_OPERATOR" } }],
      });
      await act(() => hook.result.current.store.buyResale(artwork(), listing, 1));
      expect(hook.result.current.phase).toEqual({ kind: "error", text: "Not bought: The seller no longer lets objkt sell it." });
    });

    test("refused with the artwork as the site now holds it: the page takes it, so a card drops a listing that sold", async () => {
      const now = artwork();
      site.askError = new Refused("This listing has sold or been taken down.", now);
      const { hook, fresh } = await setUp();
      await act(() => hook.result.current.store.buyResale(artwork(), listing, 1));
      expect(hook.result.current.phase).toEqual({ kind: "error", text: "Not bought: This listing has sold or been taken down." });
      expect(fresh).toEqual([now]);
      expect(wallet.sent).toEqual([]);
    });

    test("the seller's own wallet can't buy its listing; nothing is sent", async () => {
      wallet.next = ADMIN;
      const { hook } = await setUp();
      await act(() => hook.result.current.store.buyResale(artwork(), listing, 1));
      expect(hook.result.current.phase).toEqual({ kind: "error", text: "Not bought: This is your own listing." });
      expect(wallet.sent).toEqual([]);
    });

    test("a remembered wallet is shown first, then the listing is bought with it", async () => {
      wallet.remembered = BUYER;
      const { hook } = await setUp();
      await act(() => hook.result.current.store.buyResale(artwork(), listing, 1));
      expect(hook.result.current.phase).toMatchObject({ kind: "choose-wallet", address: BUYER, pending: { kind: "resale", quantity: 1 } });
      await act(() => hook.result.current.continueWith(false));
      expect(wallet.sent[0][0]).toMatchObject({ entrypoint: "fulfill_ask", amountMutez: 3_000_000 });
    });
  });
});
