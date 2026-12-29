import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import type { MarketEvent, ResaleListing } from "@/lib/nft/history";
import { firstAnswer, noAnswerReason } from "@/lib/server/first-answer";

// objkt.com's public data API (free, no key, 120 requests a minute — data.objkt.com/docs). Its indexer follows
// every Tezos marketplace (39 contracts on mainnet: objkt, Teia, hic et nunc, fxhash, akaSwap, Versum, typed,
// 8bidou…), so a collector's resale listing of an artwork shows here wherever it was listed — nothing to add by
// hand. Server only. `listing_active` holds only valid listings: the royalty intact and the seller still
// holding the copy (objkt's own definition).

const TIMEOUT_MS = 10_000;

async function query<T>(text: string, variables: Record<string, unknown>): Promise<T> {
  const question = {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query: text, variables }),
    cache: "no-store",
  } as const;
  let response: Response;
  try {
    response = await firstAnswer((signal) => fetch(TEZOS_CONTRACTS.objktData, { ...question, signal }), TIMEOUT_MS);
  } catch (error) {
    throw new Error(`objkt did not answer: ${noAnswerReason(error)}`);
  }
  if (!response.ok) throw new Error(`objkt answered ${response.status}.`);
  const body = (await response.json().catch(() => null)) as { data?: T; errors?: unknown } | null;
  if (!body?.data) throw new Error("objkt returned something the site cannot read.");
  return body.data;
}

const symbol = (value: unknown) => text((value as { symbol?: unknown } | null)?.symbol);
const text = (value: unknown) => (typeof value === "string" ? value : null);
const count = (value: unknown) => (typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null);
const group = (value: unknown) => text((value as { group?: unknown } | null)?.group) ?? "";

const LISTINGS = `query ($fa: String!, $ids: [String!]) {
  listing_active(where: { fa_contract: { _eq: $fa }, token: { token_id: { _in: $ids } } }, order_by: { price_xtz: asc }, limit: 500) {
    token { token_id }
    price_xtz
    amount_left
    seller_address
    marketplace { group }
    marketplace_contract
    bigmap_key
    currency_id
  }
}`;

// objkt's own id for tez among a listing's currencies (the same on Shadownet and mainnet).
const TEZ_CURRENCY = 1;

/** The listing's ask id when the site can buy it: on objkt's marketplace contract it knows, priced in tez. */
function askOf(row: Record<string, unknown>): number | undefined {
  const key = count(row.bigmap_key);
  const known = row.marketplace_contract === TEZOS_CONTRACTS.objktMarketplace && row.currency_id === TEZ_CURRENCY;
  return known && key !== null ? key : undefined;
}

/** Every valid resale listing of these artworks, cheapest first, by token id. */
export async function objktActiveListings(tokenIds: string[]): Promise<Map<string, ResaleListing[]>> {
  const found = new Map<string, ResaleListing[]>();
  if (!tokenIds.length) return found;
  const data = await query<{ listing_active?: Record<string, unknown>[] }>(LISTINGS, {
    fa: TEZOS_CONTRACTS.collection,
    ids: tokenIds,
  });
  for (const row of data.listing_active ?? []) {
    const tokenId = text((row.token as { token_id?: unknown } | null)?.token_id);
    const priceMutez = count(row.price_xtz);
    const editions = count(row.amount_left);
    const seller = text(row.seller_address);
    if (!tokenId || priceMutez === null || !editions || !seller) continue;
    const list = found.get(tokenId) ?? [];
    const ask = askOf(row);
    list.push({ seller, priceMutez, editions, marketplace: group(row.marketplace), ...(ask === undefined ? {} : { ask }) });
    found.set(tokenId, list);
  }
  return found;
}

const EVENTS = `query ($fa: String!, $id: String!) {
  event(
    where: { fa_contract: { _eq: $fa }, token: { token_id: { _eq: $id } }, marketplace_event_type: { _is_null: false }, reverted: { _neq: true } }
    order_by: { id: desc }
    limit: 200
  ) {
    marketplace_event_type
    price_xtz
    amount
    creator_address
    recipient_address
    timestamp
    ophash
    marketplace { group }
    currency { symbol }
  }
}`;

function marketEventOf(row: Record<string, unknown>): MarketEvent | null {
  const type = text(row.marketplace_event_type);
  const timestamp = text(row.timestamp);
  const hash = text(row.ophash);
  if (!type || !timestamp || !hash) return null;
  return {
    type,
    priceMutez: count(row.price_xtz),
    amount: count(row.amount),
    from: text(row.creator_address),
    to: text(row.recipient_address),
    timestamp,
    hash,
    marketplace: group(row.marketplace),
    ...(symbol(row.currency) === "oXTZ" ? { wrapped: true } : {}),
  };
}

/** The artwork's marketplace events (listings, sales, offers, cancellations), newest first. */
export async function objktMarketEvents(tokenId: number): Promise<MarketEvent[]> {
  const data = await query<{ event?: Record<string, unknown>[] }>(EVENTS, { fa: TEZOS_CONTRACTS.collection, id: String(tokenId) });
  return (data.event ?? []).flatMap((row) => marketEventOf(row) ?? []);
}

const COLLECTION_EVENTS = `query ($fa: String!, $after: bigint!, $order: order_by!, $limit: Int!) {
  event(
    where: { fa_contract: { _eq: $fa }, marketplace_event_type: { _is_null: false }, reverted: { _neq: true }, id: { _gt: $after } }
    order_by: { id: $order }
    limit: $limit
  ) {
    id
    marketplace_event_type
    price_xtz
    amount
    creator_address
    recipient_address
    timestamp
    ophash
    token { token_id }
    marketplace { group }
    currency { symbol }
  }
}`;

/** A marketplace event on any artwork of the collection, in the order objkt's index noted them. */
export type CollectionMarketEvent = MarketEvent & { id: number; tokenId: string };

/** The collection's marketplace events after `after`, oldest first (100 at most): sales are alerted from these. */
export async function objktEventsAfter(after: number): Promise<CollectionMarketEvent[]> {
  const variables = { fa: TEZOS_CONTRACTS.collection, after, order: "asc", limit: 100 };
  const data = await query<{ event?: Record<string, unknown>[] }>(COLLECTION_EVENTS, variables);
  return (data.event ?? []).flatMap((row): CollectionMarketEvent[] => {
    const event = marketEventOf(row);
    const id = count(row.id);
    const tokenId = text((row.token as { token_id?: unknown } | null)?.token_id);
    return event && id !== null && tokenId ? [{ ...event, id, tokenId }] : [];
  });
}

/** The newest one's number, where a watch with no history starts; 0 with none. */
export async function objktNewestEventId(): Promise<number> {
  const variables = { fa: TEZOS_CONTRACTS.collection, after: 0, order: "desc", limit: 1 };
  const data = await query<{ event?: Record<string, unknown>[] }>(COLLECTION_EVENTS, variables);
  return count(data.event?.[0]?.id) ?? 0;
}
