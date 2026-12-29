import { adminMediaCategoryHref, adminMediaStepHref, adminNftHref } from "@/lib/admin-links";
import { cut, dubaiTime, PUSH_BODY_MAX, several, type KeyedMessage, type WatchLink, type WatchMessage } from "@/lib/watch-message";
import { tellArtwork } from "./alert-words/artworks";
import { record, text, tokenKey, type ContractEvent, type Told, type WatchAlertContext } from "./alert-words/context";
import { tellControl } from "./alert-words/control";
import { OFFER_ENDS, tellOfferEnds, tellOfferMade, type OfferEnd } from "./alert-words/offers";
import { tellRoyalties, tellSales } from "./alert-words/sales";
import { explorerUrl, NETWORK_LABEL, shortWallet, TEZOS_CONTRACTS } from "./tezos-contracts";

export { decodeHistoryText } from "./alert-words/artworks";
export { artworkName, tokenKey } from "./alert-words/context";
export { offerAlertText } from "./alert-words/offers";
export type { ContractEvent, ContractFacts, TokenFacts, WatchAlertContext } from "./alert-words/context";

// The alerts for the four contracts' events (hussain-nft-contracts: control.py, minters.py, payout.py,
// collection.py, sale.py, offers.py), sorted here and worded in ./alert-words. Who controls the contracts — votes,
// objections, new wallets, the contracts allowed to sell, pausing every sale, anything sold through a contract that isn't
// the site's — is one alert per operation; a new offer is one alert each, to look at (NFT3i); a changed artwork is one
// message, several share one; and so are the sales of a check (the sale contract's `sold` and the offers contract's
// `offer_accepted`: the collection's own `bought`, sent with them, says the same).
// An event this file doesn't know is treated as a control event: better a strange alert than a silent change.
// Each alert opens the place that shows it: the wallet's row, the contract's row, or the artwork's token panel.

/** A new offer's alert, opening the Collections page's Offers, to accept or decline; `line` says it among several. */
export type OfferAlert = KeyedMessage & { line: string };
export type WatchAlerts = { security: KeyedMessage[]; offers: OfferAlert[]; routine: KeyedMessage[] };

/** At most this many alerts for control operations in one check; the rest share the last one. */
export const MAX_SECURITY_ALERTS = 5;
/** New offers in one check the same way: making one costs a stranger almost nothing, and its tez comes back. */
export const MAX_OFFER_ALERTS = 5;

type Kind = "control" | "offer" | "offer-end" | "artwork" | "sale" | "royalty";

const KINDS: Record<string, Kind> = {
  offer_made: "offer",
  offer_withdrawn: "offer-end",
  offer_declined: "offer-end",
  offer_returned: "offer-end",
  offer_accepted: "sale",
  sold: "sale",
  commercial_rights_sold: "sale",
  tokens_forwarded: "royalty",
  registered: "artwork",
  retired: "artwork",
  closed: "artwork",
  history_added: "artwork",
  royalty_set: "artwork",
  sale_set: "artwork",
  sale_paused: "artwork",
  sale_removed: "artwork",
  commercial_price_set: "artwork",
  commercial_price_removed: "artwork",
};

const kindOf = (event: ContractEvent): Kind => {
  const ofOffers = event.tag.startsWith("offer_") || event.tag === "royalty_set";
  return ofOffers && event.contract !== TEZOS_CONTRACTS.offers ? "control" : (KINDS[event.tag] ?? "control");
};

// These three events carry the bare token id; every other artwork event a record with `token_id`.
const BARE_TOKEN_TAGS = new Set(["retired", "sale_removed", "commercial_price_removed"]);

/** The artwork an event is about, as its token id ("3"), or null for an event about no artwork. */
export function tokenIdOf(event: ContractEvent): string | null {
  if (event.tag === "tokens_forwarded") return null; // its token_id is another contract's
  const value = BARE_TOKEN_TAGS.has(event.tag) ? event.payload : record(event.payload).token_id;
  return typeof value === "string" && /^\d+$/.test(value) ? value : null;
}

/** A purchase through one of the site's own contracts: its `sold` or `offer_accepted` says it. */
const isOwnPurchase = (event: ContractEvent) => {
  const { seller } = record(event.payload);
  return event.tag === "bought" && (seller === TEZOS_CONTRACTS.sale || seller === TEZOS_CONTRACTS.offers);
};

/** The contracts these events let sell his art, or that sold it, that aren't among the known ones: to be looked up. */
export function outsideContracts(events: ContractEvent[], names: Map<string, string>): string[] {
  const found = events.flatMap((event) => {
    if (event.tag === "bought") return [text(record(event.payload).seller)];
    if (event.tag.startsWith("minter_")) return [typeof event.payload === "string" ? event.payload : text(record(event.payload).minter)];
    if (event.tag === "tokens_forwarded") return [text(record(event.payload).token)];
    return [];
  });
  return [...new Set(found)].filter((address) => address && !names.has(address) && address !== TEZOS_CONTRACTS.wrappedTez);
}

/** The tokens royalties arrived in, but for objkt's wrapped tez: to be looked up, by contract and token id. */
export function otherTokens(events: ContractEvent[]): { contract: string; tokenId: string }[] {
  const found = new Map<string, { contract: string; tokenId: string }>();
  for (const event of events) {
    if (event.tag !== "tokens_forwarded") continue;
    const payload = record(event.payload);
    const contract = text(payload.token);
    if (!contract || contract === TEZOS_CONTRACTS.wrappedTez) continue;
    const tokenId = text(payload.token_id) || "0";
    found.set(tokenKey(contract, tokenId), { contract, tokenId });
  }
  return [...found.values()];
}

/** An offer's own alert, by its number on this offers contract: the watch and the site's own check raise the same one. */
export const offerAlertKey = (offerId: string | number) => `offer:${TEZOS_CONTRACTS.offers}:${offerId}`;

// While the site is on the test network, each email says its money isn't real.
export const TEST_NOTE =
  TEZOS_CONTRACTS.network === "mainnet" ? "" : ` This is ${NETWORK_LABEL[TEZOS_CONTRACTS.network]}, the test network: its money isn't real.`;
export const timeLine = (timestamp: string) => `${dubaiTime(timestamp)}.${TEST_NOTE}`;

/** Who signed an operation and when, for its email. */
function signedLine(ctx: WatchAlertContext, signer: string | null, timestamp: string): string {
  if (!signer) return timeLine(timestamp);
  const known = ctx.names.get(signer);
  return `Signed by ${known ? `${known} (${shortWallet(signer)})` : `${signer}, which isn't one of your wallets,`} on ${timeLine(timestamp)}`;
}
const operationLink = (hash: string): WatchLink[] => (hash.startsWith("event-") ? [] : [{ lead: "The operation on TzKT:", href: explorerUrl(hash) }]);

/** Several new offers in one message, when a check finds more than MAX_OFFER_ALERTS; each keeps its own alert. `made`:
 * "on objkt" for those made there, most of which only a collector can answer. */
export function moreOffersMessage(offers: string[], made?: "on objkt"): WatchMessage {
  const where = made ? "See them in Collections → Offers." : "Answer them in Collections → Offers.";
  return {
    title: `${offers.length} more offers${made ? ` ${made}` : ""}`,
    body: cut(`${offers.join(" ")} ${where}`, PUSH_BODY_MAX),
    lines: [...offers, where],
    url: adminNftHref("offers"),
  };
}

/** One artwork's token panel, its contract's row when the site doesn't have it, or the NFT list for several. */
function artworkPlace(events: ContractEvent[], ctx: WatchAlertContext): string {
  const tokens = new Set(events.map(tokenIdOf).filter((id): id is string => id !== null));
  if (tokens.size !== 1) return adminMediaCategoryHref("nft");
  const mediaId = ctx.mediaIds?.get([...tokens][0]!);
  return mediaId ? adminMediaStepHref(mediaId, "media") : adminNftHref("collection");
}

const sentence = (told: Told) => told.line ?? `${told.title}. ${told.text}`;

function groupBy(events: ContractEvent[], key: (event: ContractEvent) => string): Map<string, ContractEvent[]> {
  const groups = new Map<string, ContractEvent[]>();
  for (const event of events) groups.set(key(event), [...(groups.get(key(event)) ?? []), event]);
  return groups;
}

/** The alerts for one check's new events, oldest first. */
export function buildWatchAlerts(events: ContractEvent[], ctx: WatchAlertContext): WatchAlerts {
  const originOf = (event: ContractEvent) => (event.transactionId !== null ? ctx.origins.get(event.transactionId) : undefined);
  const operationOf = (event: ContractEvent) => originOf(event)?.hash ?? `event-${event.id}`;
  const aboutToken = (event: ContractEvent) => `${operationOf(event)}:${tokenIdOf(event)}`;

  // A purchase with its rights, or a holder buying them later, adds them to the token in the same operation: the sale
  // already says so. And a mint records its royalty for offers in its own operation: it already says it is minted.
  const soldRights = new Set(
    events
      .filter((event) => (["sold", "bought"].includes(event.tag) && record(event.payload).commercial === true) || event.tag === "commercial_rights_sold")
      .map(aboutToken)
  );
  const minted = new Set(events.filter((event) => event.tag === "registered").map(aboutToken));
  const told = events.filter(
    (event) =>
      !isOwnPurchase(event) &&
      !(event.tag === "commercial_rights_added" && soldRights.has(aboutToken(event))) &&
      !(event.tag === "royalty_set" && minted.has(aboutToken(event)))
  );
  const of = (kind: Kind) => told.filter((event) => kindOf(event) === kind);

  return {
    security: securityAlerts(groupBy(of("control"), operationOf), ctx),
    offers: of("offer").map((event) => {
      const offer = tellOfferMade(event, ctx);
      return {
        key: offerAlertKey(text(record(event.payload).offer_id)),
        line: offer.line,
        message: {
          title: offer.title,
          body: cut(offer.text, PUSH_BODY_MAX),
          lines: [offer.text, timeLine(event.timestamp)],
          links: operationLink(operationOf(event)),
          url: adminNftHref("offers"),
        },
      };
    }),
    routine: routineAlerts(of, ctx),
  };
}

function securityAlerts(operations: Map<string, ContractEvent[]>, ctx: WatchAlertContext): KeyedMessage[] {
  const all = [...operations.entries()].map(([hash, events]) => {
    const first = events[0]!;
    const signer = first.transactionId !== null ? (ctx.origins.get(first.transactionId)?.signer ?? null) : null;
    const news = tellControl(events, ctx, signer);
    const one: Told =
      news.length === 1
        ? news[0]!
        : {
            title: `${news.length} changes to your contracts`,
            text: several(news.map((item) => ({ title: item.title, said: sentence(item) }))),
            more: news.flatMap((item) => item.more ?? []),
            links: news.flatMap((item) => item.links ?? []),
            place: news[0]!.place,
          };
    return { hash, at: first.timestamp, signer, one, said: news.length > 1 ? news.map(sentence) : null };
  });
  const alone = all.length > MAX_SECURITY_ALERTS ? all.slice(0, MAX_SECURITY_ALERTS - 1) : all;
  const rest = all.slice(alone.length);

  const messages = alone.map(
    ({ hash, at, signer, one, said }): KeyedMessage => ({
      key: `op:${hash}`,
      message: {
        title: one.title,
        body: cut(one.text, PUSH_BODY_MAX),
        lines: [...(said ?? [one.text]), ...(one.more ?? []), signedLine(ctx, signer, at)],
        links: [...operationLink(hash), ...(one.links ?? [])],
        url: adminNftHref(one.place ?? "contracts"),
      },
    })
  );
  if (rest.length) {
    const lines = rest.map(({ one }) => sentence(one));
    messages.push({
      key: `ops:${rest[0]!.hash}`,
      message: {
        title: `${rest.length} more changes to your contracts`,
        body: several(rest.map(({ one }, index) => ({ title: one.title, said: lines[index]! }))),
        lines: [...lines, timeLine(rest[rest.length - 1]!.at)],
        links: rest.flatMap(({ hash }) => operationLink(hash)),
        url: adminNftHref("wallets"),
      },
    });
  }
  return messages;
}

function routineAlerts(of: (kind: Kind) => ContractEvent[], ctx: WatchAlertContext): KeyedMessage[] {
  const messages: KeyedMessage[] = [];
  const add = (
    key: string,
    events: ContractEvent[],
    title: string,
    lines: string[],
    url: string,
    more: Pick<Told, "more" | "links"> = {},
    body = cut(lines.join(" "), PUSH_BODY_MAX)
  ) =>
    messages.push({
      key: `${key}:${events[0]!.id}`,
      message: {
        title,
        body,
        lines: [...lines, ...(more.more ?? []), timeLine(events[events.length - 1]!.timestamp)],
        links: more.links,
        url,
      },
    });

  const artworks = of("artwork");
  if (artworks.length) {
    const changes = [...groupBy(artworks, (event) => tokenIdOf(event) ?? "").entries()].map(([id, events]) => tellArtwork(id, events, ctx));
    const [one] = changes;
    if (changes.length === 1) add("artwork", artworks, one!.title, [one!.text], artworkPlace(artworks, ctx), one);
    else {
      const body = several(changes.map((change) => ({ title: change.title, said: sentence(change) })));
      add("artwork", artworks, `Changes to ${changes.length} artworks`, changes.map(sentence), artworkPlace(artworks, ctx), {}, body);
    }
  }
  const ended = groupBy(of("offer-end"), (event) => event.tag);
  for (const end of OFFER_ENDS) {
    const offers = ended.get(end);
    if (!offers) continue;
    const { title, texts } = tellOfferEnds(end as OfferEnd, offers, ctx);
    add(end, offers, title, texts, artworkPlace(offers, ctx));
  }
  for (const event of of("royalty")) {
    const royalties = tellRoyalties(event, ctx);
    add("royalties", [event], royalties.title, [royalties.text], adminNftHref(royalties.place), royalties);
  }
  const sales = of("sale");
  if (sales.length) {
    const { title, texts } = tellSales(sales, ctx);
    add("sales", sales, title, texts, artworkPlace(sales, ctx));
  }
  return messages;
}
