import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";

// objkt's marketplace as the tests of NFT3k need it: the calls that made offers, the offers it still holds, and what
// wallets could pay in oXTZ. Kept on globalThis so a hoisted vi.mock can reach it.

export const MAKER = "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq";
export const ADMIN = "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP";

export type MarketChain = {
  head: number;
  down: boolean;
  calls: { id: number; level: number; key: unknown; value: unknown }[];
  open: Map<number, unknown>;
  funds: Map<string, number>;
  /** Where each look started. */
  asked: unknown[];
};
export const newMarketChain = (): MarketChain => ({ head: 1000, down: false, calls: [], open: new Map(), funds: new Map(), asked: [] });

export const offerValue = (tez: number, over: Record<string, unknown> = {}) => ({
  token: { address: TEZOS_CONTRACTS.collection, token_id: "4" },
  amount: String(Math.round(tez * 1_000_000)),
  shares: { [TEZOS_CONTRACTS.payout]: "1000" },
  target: null,
  creator: MAKER,
  currency: { tez: {} },
  condition: null,
  referrers: {},
  expiry_time: null,
  platform_fee: "500",
  ...over,
});
export const oXTZ = { currency: { fa12: TEZOS_CONTRACTS.wrappedTez } };

/** An offer made on objkt: its call, and its entry in the marketplace until it ends. */
export function makeOffer(chain: MarketChain, id: number, value: Record<string, unknown>, level = 900) {
  chain.calls.push({ id: id * 10, level, key: String(id), value });
  chain.open.set(id, value);
}

/** Stands in for lib/server/tzkt-market.ts. */
export const marketReads = (chain: () => MarketChain) => {
  const up = () => {
    if (chain().down) throw new Error("TzKT did not answer: timeout");
  };
  return {
    tzktMarketOfferCalls: async (from: { after?: number; since?: string }, limit: number) => {
      up();
      chain().asked.push(from);
      return { calls: chain().calls.filter((call) => call.id > (from.after ?? 0)).slice(0, limit), head: chain().head };
    },
    tzktMarketOffers: async (ids: number[]) => (up(), new Map(ids.flatMap((id) => (chain().open.has(id) ? [[id, chain().open.get(id)] as const] : [])))),
    tzktWrappedFunds: async () => (up(), chain().funds),
  };
};
