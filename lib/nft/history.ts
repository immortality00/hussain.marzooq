import { parseMutez } from "./token-state";

// An artwork's history (Hussain, NFT3c Gate 2: "a history of the transactions .. like objkt is doing .. mint
// date and by who .. list date and by who .. collecting date and by who with the price"), built from the
// chain: the calls to his own contracts and the token's movements (TzKT), and what happened on the marketplaces
// (objkt's indexer). objkt's own history misses purchases made through his contracts, so this one is complete.

/** A call to the sale contract or the collection, as TzKT gives it. A purchase is the collection's `buy`. */
export type ChainCall = { hash: string; timestamp: string; sender: string; amount: number; entrypoint: string; value: unknown };

/** A token's move between wallets: a mint has no `from`, a burn no `to`. */
export type TransferRecord = { timestamp: string; from: string | null; to: string | null; amount: number; hash: string | null };

/** A marketplace event (objkt's indexer): `from` sends the token (the seller), `to` receives it (the buyer). */
export type MarketEvent = {
  type: string;
  priceMutez: number | null;
  amount: number | null;
  from: string | null;
  to: string | null;
  timestamp: string;
  hash: string;
  /** The marketplace's group in objkt's indexer: "objktcom", "teia", "fxhash"… */
  marketplace: string;
  /** Paid, or offered, in oXTZ (objkt's wrapped tez, worth the same) instead of tez. */
  wrapped?: true;
};

/**
 * A collector's listing of copies they hold, valid now: royalty intact, the copies still in their wallet. `ask`: its
 * id on objkt's marketplace contract, when the site can buy it there (NFT3h); absent for any other listing.
 */
export type ResaleListing = { seller: string; priceMutez: number; editions: number; marketplace: string; ask?: number };

/** An event of the offers contract about this artwork (its payload as TzKT decodes it), with its operation. */
export type OfferEvent = { tag: string; payload: unknown; timestamp: string; hash: string };

export type HistoryEvent =
  | "created"
  | "listed"
  | "price"
  | "updated"
  | "paused"
  | "resumed"
  | "unlisted"
  | "rights-offered"
  | "rights-withdrawn"
  | "collected"
  | "rights-bought"
  | "sent"
  | "burned"
  | "retired"
  | "closed"
  | "resale-listed"
  | "resale-sold"
  | "resale-cancelled"
  | "resale-offer-made"
  | "resale-offer-cancelled"
  | "offer-made"
  | "offer-withdrawn"
  | "offer-declined"
  | "offer-returned"
  | "offer-accepted";

export type HistoryRow = {
  event: HistoryEvent;
  /** Who did it, or who received it (a collect, a resale). */
  who: string | null;
  /** The other side: who a copy was sent to, or who sold it on a marketplace. */
  other: string | null;
  priceMutez: number | null;
  /** The price is in oXTZ. */
  wrapped?: true;
  quantity: number | null;
  commercial: boolean;
  marketplace: string | null;
  at: string;
  hash: string;
};

const record = (value: unknown) => (value && typeof value === "object" ? (value as Record<string, unknown>) : {});
const text = (value: unknown) => (typeof value === "string" ? value : null);
const byTime = (a: { timestamp: string }, b: { timestamp: string }) => Date.parse(a.timestamp) - Date.parse(b.timestamp);

function row(event: HistoryEvent, call: { hash: string; timestamp: string }, fields: Partial<HistoryRow> = {}): HistoryRow {
  return {
    event,
    who: null,
    other: null,
    priceMutez: null,
    quantity: null,
    commercial: false,
    marketplace: null,
    at: call.timestamp,
    hash: call.hash,
    ...fields,
  };
}

export const MARKET_SALES = new Set(["list_buy", "offer_accept", "offer_floor_accept", "dutch_auction_buy", "english_auction_settle"]);

const OFFER_ROWS: Record<string, HistoryEvent> = {
  offer_made: "offer-made",
  offer_withdrawn: "offer-withdrawn",
  offer_declined: "offer-declined",
  offer_returned: "offer-returned",
  offer_accepted: "offer-accepted",
};

/** The offers contract's events for this artwork, as rows: made, withdrawn, declined, returned, accepted (the copy
 * from its seller — the collection's own, shown as Hussain's — to the offer's maker). */
function offerRows(events: OfferEvent[], collectionAddress: string, creator: string | null): HistoryRow[] {
  return events.flatMap((event) => {
    const kind = OFFER_ROWS[event.tag];
    if (!kind) return [];
    const value = record(event.payload);
    const seller = text(value.seller);
    return [
      row(kind, event, {
        who: text(value.maker),
        other: kind === "offer-accepted" ? (seller === collectionAddress ? creator : seller) : null,
        priceMutez: parseMutez(value.amount),
      }),
    ];
  });
}

/**
 * Every row, newest first. `collectionAddress`: the collection, whose own copies (created at registration, handed
 * over by a purchase, destroyed by a close or a retirement) are told by those calls, never as moves of their own.
 * An accepted offer is one row: the collection's purchase or the holder's transfer inside it isn't told again.
 */
export function buildHistory(input: {
  collectionAddress: string;
  sale: ChainCall[];
  collection: ChainCall[];
  transfers: TransferRecord[];
  market: MarketEvent[];
  offers?: OfferEvent[];
  /** Hussain's wallet, named as the seller of an offer accepted for a copy the collection held. */
  creator?: string | null;
}): HistoryRow[] {
  const rows: HistoryRow[] = offerRows(input.offers ?? [], input.collectionAddress, input.creator ?? null);
  const acceptedHashes = new Set(rows.filter((entry) => entry.event === "offer-accepted").map((entry) => entry.hash));

  for (const call of [...input.collection].sort(byTime)) {
    const value = record(call.value);
    if (call.entrypoint === "register") rows.push(row("created", call, { who: call.sender }));
    if (call.entrypoint === "retire") rows.push(row("retired", call, { who: call.sender }));
    if (call.entrypoint === "close") rows.push(row("closed", call, { who: call.sender }));
    if (call.entrypoint === "buy" && !acceptedHashes.has(call.hash)) {
      rows.push(
        row("collected", call, {
          who: text(value.recipient) ?? call.sender,
          quantity: parseMutez(value.quantity),
          priceMutez: call.amount,
          commercial: value.commercial === true,
        })
      );
    }
  }

  // Walked oldest first, so a new price reads as a change and a listing after a removal as a new listing.
  let listed: number | null = null;
  for (const call of [...input.sale].sort(byTime)) {
    const value = record(call.value);
    const by = { who: call.sender };
    switch (call.entrypoint) {
      case "set_sale": {
        const price = parseMutez(value.price);
        rows.push(row(listed === null ? "listed" : price !== listed ? "price" : "updated", call, { ...by, priceMutez: price }));
        listed = price;
        break;
      }
      case "remove_sale":
        listed = null;
        rows.push(row("unlisted", call, by));
        break;
      case "set_sale_paused":
        rows.push(row(value.paused === true ? "paused" : "resumed", call, by));
        break;
      case "set_commercial_price":
        rows.push(row("rights-offered", call, { ...by, priceMutez: parseMutez(value.price) }));
        break;
      case "remove_commercial_price":
        rows.push(row("rights-withdrawn", call, by));
        break;
      case "buy_commercial_rights":
        rows.push(row("rights-bought", call, { ...by, priceMutez: call.amount }));
        break;
    }
  }

  const marketHashes = new Set(input.market.map((event) => event.hash));
  const collectedHashes = new Set(rows.filter((entry) => entry.event === "collected").map((entry) => entry.hash));
  for (const move of input.transfers) {
    if (!move.hash || marketHashes.has(move.hash) || acceptedHashes.has(move.hash)) continue;
    if (move.from === input.collectionAddress || move.to === input.collectionAddress) continue;
    // A copy created for a buyer (an open edition's) is a purchase, told with its price above; one no purchase call
    // explains is still a copy collected, so nothing the chain holds goes missing from the history.
    if (move.from === null) {
      if (move.to && !collectedHashes.has(move.hash)) {
        rows.push(row("collected", { hash: move.hash, timestamp: move.timestamp }, { who: move.to, quantity: move.amount }));
      }
      continue;
    }
    rows.push(
      move.to === null
        ? row("burned", { hash: move.hash, timestamp: move.timestamp }, { who: move.from, quantity: move.amount })
        : row("sent", { hash: move.hash, timestamp: move.timestamp }, { who: move.from, other: move.to, quantity: move.amount })
    );
  }

  for (const event of input.market) {
    const wrapped = event.wrapped ? { wrapped: event.wrapped } : {};
    const where = { marketplace: event.marketplace, priceMutez: event.priceMutez, quantity: event.amount, ...wrapped };
    if (event.type === "list_create") rows.push(row("resale-listed", event, { ...where, who: event.from }));
    else if (event.type === "offer_create") rows.push(row("resale-offer-made", event, { ...where, who: event.from }));
    else if (event.type === "offer_cancel") rows.push(row("resale-offer-cancelled", event, { ...where, who: event.from }));
    else if (event.type === "list_cancel") rows.push(row("resale-cancelled", event, { ...where, who: event.from, priceMutez: null }));
    else if (MARKET_SALES.has(event.type)) rows.push(row("resale-sold", event, { ...where, who: event.to, other: event.from }));
  }

  return rows.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 100);
}

const MARKETPLACES: Record<string, string> = {
  objktcom: "objkt",
  teia: "Teia",
  hen: "hic et nunc",
  fxhash: "fxhash",
  akaswap: "akaSwap",
  versum: "Versum",
  typed: "typed",
  "8bidou": "8bidou",
  "8scribo": "8scribo",
  emprops: "EmProps",
  dogami: "Dogami",
};

/** A marketplace's name as people know it. */
export const marketplaceName = (group: string | null) => (group ? (MARKETPLACES[group] ?? group) : "a marketplace");

const LABELS: Record<HistoryEvent, string> = {
  created: "Created",
  listed: "Listed",
  price: "Price changed",
  updated: "Listing updated",
  paused: "Sale paused",
  resumed: "Sale resumed",
  unlisted: "Listing removed",
  "rights-offered": "Commercial rights offered",
  "rights-withdrawn": "Commercial rights withdrawn",
  collected: "Collected",
  "rights-bought": "Commercial rights bought",
  sent: "Sent",
  burned: "Burned",
  retired: "Retired",
  closed: "Edition closed",
  "resale-listed": "Listed",
  "resale-sold": "Sold",
  "resale-cancelled": "Listing cancelled",
  "resale-offer-made": "Offer made",
  "resale-offer-cancelled": "Offer cancelled",
  "offer-made": "Offer made",
  "offer-withdrawn": "Offer withdrawn",
  "offer-declined": "Offer declined",
  "offer-returned": "Offer returned",
  "offer-accepted": "Offer accepted",
};

/** What happened, in words: "Collected ×2", "Collected with commercial rights", "Sold on objkt". */
export function historyLabel(entry: HistoryRow): string {
  const base = LABELS[entry.event];
  if (entry.event === "collected" && entry.commercial) return "Collected with commercial rights";
  const many = entry.quantity !== null && entry.quantity > 1 ? ` ×${entry.quantity}` : "";
  if (entry.event.startsWith("resale-")) return `${base}${many} on ${marketplaceName(entry.marketplace)}`;
  if (entry.event === "collected" || entry.event === "sent" || entry.event === "burned") return `${base}${many}`;
  return base;
}

/**
 * Collectors' listings as the page keeps them: the cheapest price, how much is listed, and the cheapest few listings
 * (`offers`), so the card and the window offer Buy at once instead of after the chain read (Hussain, NFT2d Gate 2:
 * "the buy button take too long to appear"). A purchase always reads its listing again from the chain first.
 */
export type ResaleSummary = { lowestMutez: number; listings: number; editions: number; offers: ResaleListing[] };

/** How many of the cheapest listings the page keeps. */
export const RESALE_OFFERS = 4;

/** The cheapest resale price, how much is listed and the cheapest listings; null when nothing is. */
export function resaleSummary(listings: ResaleListing[] | undefined): ResaleSummary | null {
  if (!listings?.length) return null;
  return {
    lowestMutez: Math.min(...listings.map((listing) => listing.priceMutez)),
    listings: listings.length,
    editions: listings.reduce((sum, listing) => sum + listing.editions, 0),
    offers: [...listings].sort((a, b) => a.priceMutez - b.priceMutez).slice(0, RESALE_OFFERS),
  };
}
