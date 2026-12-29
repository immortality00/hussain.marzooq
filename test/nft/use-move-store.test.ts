// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { MoveWhat } from "@/components/nft/collect/useMoveStore";
import { objktOffer, siteOffer, type MarketOffer } from "@/lib/nft/market-offers";
import type { ContractCall } from "@/lib/nft/contract-calls";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import type { PublicNftItem } from "@/lib/server/public-nfts";

// The NFT page's offers (NFT3i) through the store that signs and follows them: which wallet must sign, exactly what
// is sent, and what the panel says after. The wallet and the site are stand-ins.

const HOLDER = "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq";
const OTHER = "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP";
const HASH = `oo${"A".repeat(49)}`;
const NOW = "2026-12-23T10:00:00Z";
const { offers, collection } = TEZOS_CONTRACTS;

const { site, wallet, kept } = vi.hoisted(() => ({
  kept: [] as string[],
  site: { follow: null as unknown, market: null as unknown, asked: [] as unknown[] },
  wallet: { remembered: null as string | null, next: "", signsAs: null as string | null, sent: [] as ContractCall[][], sendError: null as unknown, gone: false },
}));

vi.mock("@/lib/client/nft-public-api", () => {
  class ListingRefused extends Error {
    constructor(
      message: string,
      readonly item: unknown
    ) {
      super(message);
    }
  }
  return {
    ListingRefused,
    followOperation: async () => site.follow,
    readMarketOffer: async (...asked: unknown[]) => {
      site.asked.push(asked);
      if (typeof site.market === "string") throw new ListingRefused(site.market, { id: "refreshed" });
      return site.market;
    },
  };
});
vi.mock("@/lib/client/collector-wallet", () => ({ rememberCollector: (address: string) => kept.push(address) }));
vi.mock("@/lib/client/tezos-wallet", () => ({
  onWalletAccount: () => {},
  onWaitingApp: () => {},
  hasStoredWallet: () => Boolean(wallet.remembered),
  activeWalletAddress: async () => wallet.remembered,
  connectWallet: async () => wallet.next,
  disconnectWallet: async () => {
    wallet.remembered = null;
  },
  sendCalls: async (calls: (sender: string) => ContractCall[]) => {
    if (wallet.gone) {
      wallet.gone = false;
      throw new (await import("@/lib/nft/contract-errors")).WalletGone();
    }
    if (wallet.sendError) throw wallet.sendError;
    wallet.sent.push(calls(wallet.signsAs ?? wallet.remembered ?? wallet.next));
    return { hash: HASH };
  },
}));

const item = { id: "64b000000000000000000001", token: { tokenId: 4 } } as unknown as PublicNftItem;
const fresh = { ...item, title: "Fresh" } as PublicNftItem;

async function run(what: MoveWhat, signer: string | null) {
  // Loaded afresh: the wallet module remembers the last account.
  vi.resetModules();
  const { useMoveStore } = await import("@/components/nft/collect/useMoveStore");
  const onFresh = vi.fn();
  const onMoved = vi.fn();
  const { result } = renderHook(() => useMoveStore(onFresh, onMoved));
  await act(async () => void (await result.current.start(item, what, signer)));
  return { phase: result.current.phaseOf(item.id), store: result.current, onFresh, onMoved };
}

beforeEach(() => {
  vi.setSystemTime(new Date(NOW));
  kept.length = 0;
  Object.assign(site, { follow: { state: "confirmed", item: fresh }, market: null, asked: [] });
  Object.assign(wallet, { remembered: HOLDER, next: "", signsAs: null, sent: [], sendError: null, gone: false });
});

describe("making an offer", () => {
  test("any wallet can: one call carrying exactly the tez, for the days chosen, and that wallet is remembered", async () => {
    const { phase, onFresh, onMoved } = await run({ kind: "offer", amountMutez: 2_500_000, days: 3 }, null);
    expect(wallet.sent).toEqual([
      [{ contract: offers, entrypoint: "offer", args: { token_id: "4", expiry: "2026-12-26T10:00:00Z" }, amountMutez: 2_500_000 }],
    ]);
    expect(kept).toEqual([HOLDER]);
    expect(phase).toMatchObject({ kind: "done", what: "offer", hash: HASH });
    expect(onFresh).toHaveBeenCalledWith(fresh);
    expect(onMoved).toHaveBeenCalled();
  });

  test("cancelled in the wallet: back to the form, nothing said, no wallet remembered", async () => {
    wallet.sendError = { type: "error", errorType: "ABORTED_ERROR" };
    const { phase } = await run({ kind: "offer", amountMutez: 2_500_000, days: 7 }, null);
    expect(phase).toEqual({ kind: "idle" });
    expect(kept).toEqual([]);
  });

  test("refused by the chain: said so, and that only the fee was spent", async () => {
    site.follow = { state: "failed" };
    const { phase } = await run({ kind: "offer", amountMutez: 2_500_000, days: 7 }, null);
    expect(phase).toMatchObject({ kind: "error", text: "Offer not made: the chain refused it. Only the network fee was spent." });
  });
});

describe("taking an offer back", () => {
  test("only its maker's wallet: another one connected is asked to switch, and nothing is sent", async () => {
    wallet.remembered = OTHER;
    wallet.next = OTHER;
    const { phase } = await run({ kind: "withdraw", offerId: 7 }, HOLDER);
    expect(phase).toMatchObject({ kind: "error", what: "withdraw" });
    expect((phase as { text: string }).text).toMatch(/^Not withdrawn: Connect tz1cme.*: it made the offer\.$/);
    expect(wallet.sent).toEqual([]);
  });

  test("a wallet that switches account at the last moment is refused before anything is sent", async () => {
    wallet.signsAs = OTHER;
    const { phase } = await run({ kind: "withdraw", offerId: 7 }, HOLDER);
    expect((phase as { text: string }).text).toMatch(/^Not withdrawn: Switch your wallet to tz1cme/);
    expect(wallet.sent).toEqual([]);
  });

  test("its connection gone: the maker connects again and it goes on; another wallet picked there is refused", async () => {
    Object.assign(wallet, { gone: true, next: HOLDER });
    await run({ kind: "withdraw", offerId: 7 }, HOLDER);
    expect(wallet.sent).toEqual([[{ contract: offers, entrypoint: "withdraw", args: "7" }]]);

    Object.assign(wallet, { remembered: HOLDER, gone: true, next: OTHER, sent: [] });
    const { phase } = await run({ kind: "withdraw", offerId: 7 }, HOLDER);
    expect((phase as { text: string }).text).toMatch(/^Not withdrawn: Switch your wallet to tz1cme/);
    expect(wallet.sent).toEqual([]);
  });

  test("withdrawn, or returned once expired", async () => {
    await run({ kind: "withdraw", offerId: 7 }, HOLDER);
    await run({ kind: "return", offerIds: [7] }, HOLDER);
    expect(wallet.sent).toEqual([
      [{ contract: offers, entrypoint: "withdraw", args: "7" }],
      [{ contract: offers, entrypoint: "return_expired", args: ["7"] }],
    ]);
  });
});

describe("accepting an offer", () => {
  test("the holder signs once for all three calls, and is told what arrived", async () => {
    const { phase } = await run({ kind: "accept", offer: siteOffer({ id: 7, maker: OTHER, amountMutez: 2_500_000, expiry: "2027-01-01T00:00:00Z" }, 1000) }, HOLDER);
    expect(site.asked).toEqual([]);
    expect(wallet.sent).toHaveLength(1);
    expect(wallet.sent[0].map((call) => [call.contract, call.entrypoint])).toEqual([
      [collection, "update_operators"],
      [offers, "accept"],
      [collection, "update_operators"],
    ]);
    expect((phase as { text: string }).text).toMatch(/^Sold to tz1YQY.*\. 2\.25 XTZ is in your wallet\.$/);
  });
});

describe("accepting an offer made on objkt (NFT3k)", () => {
  const { objktMarketplace } = TEZOS_CONTRACTS;
  const market: MarketOffer = { id: 119, maker: OTHER, amountMutez: 5_000_000, currency: "oXTZ", expiry: null, royalty: 1000, fee: 500 };

  test("read again first, then one approval through objkt's marketplace, and what arrived is said in its currency", async () => {
    site.market = market;
    const { phase } = await run({ kind: "accept", offer: objktOffer(market) }, HOLDER);
    expect(site.asked).toEqual([[item.id, 119]]);
    expect(wallet.sent).toHaveLength(1);
    expect(wallet.sent[0].map((call) => [call.contract, call.entrypoint])).toEqual([
      [collection, "update_operators"],
      [objktMarketplace, "fulfill_offer"],
      [collection, "update_operators"],
    ]);
    expect((phase as { text: string }).text).toMatch(/^Sold to tz1YQY.*\. 4\.25 oXTZ is in your wallet\.$/);
  });

  test("ended meanwhile: said so, the page takes the artwork it came back with, and no wallet opens", async () => {
    site.market = "This offer has already ended.";
    const { phase, onFresh } = await run({ kind: "accept", offer: objktOffer(market) }, HOLDER);
    expect(phase).toMatchObject({ kind: "error", text: "Not accepted: This offer has already ended." });
    expect(onFresh).toHaveBeenCalledWith({ id: "refreshed" });
    expect(wallet.sent).toEqual([]);
  });

  test("paying less than the panel said, or in something else: nothing is sent", async () => {
    for (const change of [{ amountMutez: 4_000_000 }, { fee: 1000 }, { currency: "XTZ" }]) {
      site.market = { ...market, ...change };
      const { phase } = await run({ kind: "accept", offer: objktOffer(market) }, HOLDER);
      expect(phase).toMatchObject({ kind: "error", text: "Not accepted: What the offer pays has changed. Close this and open it again." });
    }
    expect(wallet.sent).toEqual([]);
  });
});
