import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { tzktBigMapValues, tzktHeadLevel, tzktRequest } from "./tzkt";

// objkt's marketplace contract as the site reads it for collectors' offers (NFT3k), through TzKT like every chain read.
// Its offers are found by the calls that made them, after the last one read: asking its big map for one collection's
// offers makes TzKT scan millions of entries, and times out when there are few (measured on mainnet, 2026-12-29).

const { objktMarketplace, wrappedTez, payout } = TEZOS_CONTRACTS;

/** A call that made an offer on objkt, for any collection: the entry it added to the marketplace's `offers`. */
export type MarketOfferCall = { id: number; level: number; key: unknown; value: unknown };

type Diff = { path?: unknown; action?: unknown; content?: { key?: unknown; value?: unknown } | null };

function offerCallOf(entry: Record<string, unknown>): MarketOfferCall | null {
  if (typeof entry.id !== "number" || typeof entry.level !== "number") return null;
  const diffs = Array.isArray(entry.diffs) ? (entry.diffs as Diff[]) : [];
  const added = diffs.find((diff) => diff.path === "offers" && diff.action === "add_key");
  return { id: entry.id, level: entry.level, key: added?.content?.key, value: added?.content?.value };
}

/** The offers made on objkt after a call (or since a time, with none read yet), oldest first, and the chain level TzKT
 * had: the caller keeps only those deep enough to be final. */
export async function tzktMarketOfferCalls(from: { after: number } | { since: string }, limit: number): Promise<{ calls: MarketOfferCall[]; head: number }> {
  const query = new URLSearchParams({
    target: objktMarketplace,
    entrypoint: "offer",
    status: "applied",
    ...("after" in from ? { "id.gt": String(from.after) } : { "timestamp.ge": from.since }),
    "sort.asc": "id",
    limit: String(limit),
    select: "id,level,diffs",
  });
  const { body, level } = await tzktRequest(`/v1/operations/transactions?${query}`);
  if (!Array.isArray(body)) throw new Error("TzKT returned no list of offers.");
  const calls = (body as Record<string, unknown>[]).map(offerCallOf).filter((call): call is MarketOfferCall => call !== null);
  return { calls, head: level ?? (await tzktHeadLevel()) };
}

/** Those of these offers still open on objkt, by id: accepted, cancelled ones are missing. */
export async function tzktMarketOffers(ids: number[]): Promise<Map<number, unknown>> {
  const values = await tzktBigMapValues(objktMarketplace, "offers", ids.map(String), { strict: true });
  return new Map([...values].map(([key, value]) => [Number(key), value]));
}

/** What each wallet could pay in oXTZ through objkt's marketplace now: its balance, within what it lets objkt take. */
export async function tzktWrappedFunds(wallets: string[]): Promise<Map<string, number>> {
  const ledger = await tzktBigMapValues(wrappedTez, "ledger", [...new Set(wallets)], { strict: true });
  return new Map(
    [...ledger].map(([wallet, value]) => {
      const { balance, approvals } = (value ?? {}) as { balance?: unknown; approvals?: Record<string, unknown> | null };
      // An allowance is often set to far more than a whole number holds: only its size matters.
      const amount = Math.min(Number(balance ?? 0), Number(approvals?.[objktMarketplace] ?? 0));
      return [wallet, Number.isFinite(amount) ? amount : 0];
    })
  );
}

/** What an operation paid the payout contract, in tez and in oXTZ: the royalty of a sale on a marketplace. Throws while
 * TzKT doesn't know the operation: never "nothing" by mistake. */
export async function tzktRoyaltiesPaid(hash: string): Promise<{ tezMutez: number; wrappedMutez: number }> {
  const { body } = await tzktRequest(`/v1/operations/transactions/${encodeURIComponent(hash)}`);
  if (!Array.isArray(body) || !body.length) throw new Error("TzKT doesn't show that operation.");
  let tezMutez = 0;
  let wrappedMutez = 0;
  for (const entry of body as Record<string, unknown>[]) {
    if (entry.status !== "applied") continue;
    const target = (entry.target as { address?: unknown } | null)?.address;
    const { entrypoint, value } = (entry.parameter ?? {}) as { entrypoint?: unknown; value?: { to?: unknown; value?: unknown } | null };
    if (target === payout && typeof entry.amount === "number") tezMutez += entry.amount;
    if (target === wrappedTez && entrypoint === "transfer" && value?.to === payout) wrappedMutez += Number(value.value) || 0;
  }
  return { tezMutez, wrappedMutez };
}
