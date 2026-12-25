import { adminMediaCategoryHref, adminMediaStepHref, adminNftHref, type NftFocus } from "@/lib/admin-links";
import { capitalize, cut, dubaiTime, PUSH_BODY_MAX, type KeyedMessage, type WatchMessage } from "@/lib/watch-message";
import { FREE_MUTEZ } from "./mint-fields";
import { priceText } from "./purchase";
import { explorerUrl, NETWORK_LABEL, shortWallet, TEZOS_CONTRACTS } from "./tezos-contracts";
import { wrappedText } from "./wallet-balance";

// The alerts for the four contracts' events (hussain-nft-contracts: control.py, minters.py, payout.py,
// collection.py, sale.py, offers.py). Who controls the contracts — votes, objections, new wallets, minters, pausing
// every sale, a purchase through any sale contract but the site's two — is one alert per operation; a new offer is one
// alert each, to look at (NFT3i); anything else changed on an artwork is one summary per check, and so are sales (the
// sale contract's `sold` and the offers contract's `offer_accepted`: the collection's own `bought`, sent with them,
// says the same).
// An event this file doesn't know is treated as a control event: better a strange alert than a silent change.
// Each alert opens the place that shows it: the wallet's row, the contract's row, or the artwork's token panel.

/** An event as the watch reads it from TzKT. */
export type ContractEvent = {
  id: number;
  level: number;
  timestamp: string;
  contract: string;
  tag: string;
  payload: unknown;
  transactionId: number | null;
};

export type WatchAlertContext = {
  /** Each transaction's operation hash and the wallet that signed it. */
  origins: Map<number, { hash: string; signer: string | null }>;
  /** Who a known address is: "the admin wallet", "the sale contract". */
  names: Map<string, string>;
  /** Each artwork's title, by token id. */
  titles: Map<string, string>;
  /** Each artwork's item in the media library, by token id. */
  mediaIds?: Map<string, string>;
};

/** `offers`: one alert per new offer, opening the Collections page's Offers, to accept or decline. */
export type WatchAlerts = { security: KeyedMessage[]; offers: KeyedMessage[]; routine: KeyedMessage[] };

const HOUR_MS = 60 * 60_000;
// The contracts' own durations (control.py): a lone vote waits 48 hours, a vote counts for 9 days, and a change both
// wallets approved stays open for 7.
const ALONE_AFTER_MS = 48 * HOUR_MS;
const VOTE_COUNTS_MS = 9 * 24 * HOUR_MS;
const APPROVAL_OPEN_MS = 7 * 24 * HOUR_MS;

/** At most this many alerts for control operations in one check; the rest share the last one. */
export const MAX_SECURITY_ALERTS = 5;
/** New offers in one check the same way: making one costs a stranger almost nothing, and its tez comes back. */
export const MAX_OFFER_ALERTS = 5;
const HISTORY_TEXT_MAX = 120;

const record = (value: unknown) =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
const text = (value: unknown) => (typeof value === "string" ? value : "");
const count = (value: unknown) => (typeof value === "string" && /^\d+$/.test(value) ? Number(value) : 0);
const later = (timestamp: string, ms: number) => dubaiTime(new Date(timestamp).getTime() + ms);
/** Capitalizes "the admin wallet" or "token #3", never an address. */
const startSentence = (value: string) => (/^[a-z]+[\s#]/.test(value) ? capitalize(value) : value);

function namer(ctx: WatchAlertContext) {
  return (address: string) => {
    const name = ctx.names.get(address);
    return name ? `${name} (${shortWallet(address)})` : shortWallet(address);
  };
}

/** The text an artwork's history entry holds: bytes, sent as hex. */
export function decodeHistoryText(hex: unknown): string {
  if (typeof hex !== "string" || !/^(?:[0-9a-f]{2})*$/i.test(hex)) return "";
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  const decoded = new TextDecoder("utf-8").decode(bytes);
  return cut(decoded.replace(/[\u0000-\u001f\u007f]/g, " "), HISTORY_TEXT_MAX);
}

/** `place`: where a control event shows on the Collections page. */
type Described = { title: string; sentence: string; kind: "control" | "offer" | "artwork" | "sale"; place?: NftFocus };

/** An artwork in an alert: its title, or its number when the site has none for it. */
export const artworkName = (title: string | null | undefined, tokenId: string | number) => (title ? `“${title}”` : `token #${tokenId}`);

function describer(ctx: WatchAlertContext) {
  const who = namer(ctx);
  const artwork = (tokenId: unknown) => {
    const id = typeof tokenId === "string" ? tokenId : String(count(tokenId));
    return artworkName(ctx.titles.get(id), id);
  };
  const contract = (address: string) => ctx.names.get(address) ?? shortWallet(address);
  const voter = (byAdmin: boolean) => (byAdmin ? "the admin wallet" : "the guardian");
  const otherVoter = (byAdmin: boolean) => (byAdmin ? "the guardian" : "the admin wallet");

  function control(event: ContractEvent): Described | null {
    const [role, action] = splitTag(event.tag);
    if (!role || !action) return null;
    const place = contract(event.contract);
    const label = role === "payout" ? "the payout wallet" : `${place}'s ${role === "admin" ? "admin wallet" : "guardian"}`;
    const noun = role === "payout" ? "payout wallet" : role === "admin" ? "admin wallet" : "guardian";
    const suffix = role === "payout" ? "" : ` — ${place.replace(/^the /, "")}`;
    const payload = record(event.payload);
    const shown = role as "admin" | "guardian" | "payout";

    if (action === "vote") {
      const byAdmin = payload.by_admin === true;
      const candidate = who(text(payload.candidate));
      const title = `${role === "payout" ? "Payout" : role === "admin" ? "Admin wallet" : "Guardian"} vote${suffix}`;
      const sentence =
        payload.approved === true
          ? `Both wallets voted for ${candidate} as ${label}. It can take over until ${later(event.timestamp, APPROVAL_OPEN_MS)}.`
          : `${startSentence(voter(byAdmin))} voted for ${candidate} as ${label}. Unless ${otherVoter(byAdmin)} objects, it can take over from ${later(event.timestamp, ALONE_AFTER_MS)}.`;
      return { title, sentence, kind: "control", place: shown };
    }
    if (action === "objection") {
      const byAdmin = event.payload === true;
      return {
        title: `${role === "payout" ? "Payout" : role === "admin" ? "Admin wallet" : "Guardian"} objection${suffix}`,
        sentence: `${startSentence(voter(byAdmin))} objected to a new ${noun}, or cancelled its own vote. Until ${later(event.timestamp, VOTE_COUNTS_MS)}, no new ${noun} can take over on ${otherVoter(byAdmin)}'s vote alone.`,
        kind: "control",
        place: shown,
      };
    }
    if (action === "changed") {
      const address = shortWallet(text(event.payload));
      return {
        title: `${role === "payout" ? "Payout wallet" : role === "admin" ? "Admin wallet" : "Guardian"} changed${suffix}`,
        sentence:
          role === "payout"
            ? `${address} is now the payout wallet: every sale and royalty goes to it.`
            : `${address} is now ${label}.`,
        kind: "control",
        place: shown,
      };
    }
    return null;
  }

  function minter(event: ContractEvent): Described | null {
    const payload = record(event.payload);
    switch (event.tag) {
      case "minter_vote": {
        const byAdmin = payload.by_admin === true;
        const candidate = who(text(payload.minter));
        return {
          title: "Minter vote",
          sentence:
            payload.approved === true
              ? `Both wallets voted to add ${candidate} as a minter.`
              : `${startSentence(voter(byAdmin))} voted to add ${candidate} as a minter. Unless ${otherVoter(byAdmin)} objects, either wallet can add it from ${later(event.timestamp, ALONE_AFTER_MS)}.`,
          kind: "control",
          place: "minters",
        };
      }
      case "minter_objection":
        return {
          title: "Minter objection",
          sentence: `${startSentence(voter(payload.by_admin === true))} objected to adding ${who(text(payload.minter))} as a minter, or cancelled its own vote.`,
          kind: "control",
          place: "minters",
        };
      case "minter_added":
        return { title: "Minter added", sentence: `${startSentence(who(text(event.payload)))} can now sell copies.`, kind: "control", place: "minters" };
      case "minter_removed":
        return { title: "Minter removed", sentence: `${startSentence(who(text(event.payload)))} can no longer sell copies.`, kind: "control", place: "minters" };
      case "bought": {
        // Only a purchase naming another sale contract reaches here (buildWatchAlerts leaves the site's own out).
        const name = artwork(payload.token_id);
        const quantity = Math.max(1, count(payload.quantity));
        return {
          title: "Purchase through another sale contract",
          sentence: `${startSentence(name)}${quantity > 1 ? ` ×${quantity}` : ""} was bought for ${priceText(count(payload.paid))}${payload.commercial === true ? " with its commercial rights" : ""} through ${who(text(payload.seller))}, not the site's sale contract, for ${who(text(payload.recipient))}.`,
          kind: "control",
          place: "minters",
        };
      }
      case "all_paused": {
        // Pause all sales switches the sale contract and the offers contract in one approval.
        const offers = event.contract === TEZOS_CONTRACTS.offers;
        return event.payload === true
          ? { title: "All sales paused", sentence: offers ? "Offers are paused too." : "Every sale is paused.", kind: "control", place: "sale" }
          : { title: "All sales resumed", sentence: offers ? "Offers are open again." : "Sales are open again.", kind: "control", place: "sale" };
      }
      default:
        return null;
    }
  }

  function offer(event: ContractEvent): Described | null {
    if (event.contract !== TEZOS_CONTRACTS.offers) return null;
    const payload = record(event.payload);
    const name = artwork(payload.token_id);
    const amount = priceText(count(payload.amount));
    const maker = who(text(payload.maker));
    switch (event.tag) {
      case "offer_made":
        return { ...offerAlertText({ name, amountMutez: count(payload.amount), maker, expiry: text(payload.expiry) }), kind: "offer" };
      case "offer_withdrawn":
        return { title: `Offer withdrawn — ${name}`, sentence: `${startSentence(maker)} withdrew its offer of ${amount} for ${name}.`, kind: "artwork" };
      case "offer_declined":
        return {
          title: `Offer declined — ${name}`,
          sentence: `The offer of ${amount} from ${maker} for ${name} was declined; its tez went back.`,
          kind: "artwork",
        };
      case "offer_returned":
        return {
          title: `Offer returned — ${name}`,
          sentence: `The expired offer of ${amount} from ${maker} for ${name} went back to its maker.`,
          kind: "artwork",
        };
      case "offer_accepted": {
        const seller = text(payload.seller);
        const royalty = count(payload.royalty);
        return {
          title: `Offer accepted — ${name}`,
          sentence:
            seller === TEZOS_CONTRACTS.collection
              ? `${startSentence(name)} sold to ${maker} for ${amount}, their accepted offer. The tez went to the payout wallet.`
              : `${startSentence(who(seller))} sold a copy of ${name} to ${maker} for ${amount}, accepting an offer${royalty ? `; ${priceText(royalty)} royalty` : ""}.`,
          kind: "sale",
        };
      }
      case "royalty_set":
        return {
          title: `Royalty for offers — ${name}`,
          sentence: `${startSentence(name)}'s royalty for offers is recorded: ${count(payload.royalty) / 100}%.`,
          kind: "artwork",
        };
      default:
        return null;
    }
  }

  function piece(event: ContractEvent): Described | null {
    const payload = record(event.payload);
    switch (event.tag) {
      case "registered": {
        const name = artwork(payload.token_id);
        const cap = count(payload.cap);
        const edition =
          cap === 1 ? "a 1/1" : cap > 1 ? `an edition of ${cap}` : `an open edition until ${dubaiTime(text(payload.mint_end))}`;
        const floor = count(payload.floor);
        const rights = typeof payload.commercial_floor === "string" ? `, commercial rights from ${priceText(count(payload.commercial_floor))}` : "";
        return {
          title: `Registered — ${name}`,
          sentence: `${startSentence(name)} registered${name.startsWith("token #") ? "" : ` as token #${text(payload.token_id)}`}: ${edition}, ${floor <= FREE_MUTEZ ? "free" : `floor ${priceText(floor)}`}${rights}.`,
          kind: "artwork",
        };
      }
      case "retired": {
        const name = artwork(event.payload);
        return { title: `Retired — ${name}`, sentence: `${startSentence(name)} retired: its copies were destroyed and it can never be sold.`, kind: "artwork" };
      }
      case "closed": {
        const name = artwork(payload.token_id);
        const burned = count(payload.burned);
        const destroyed = burned === 1 ? "the copy the collection held was destroyed" : `the ${burned} copies the collection held were destroyed`;
        return {
          title: `Edition closed — ${name}`,
          sentence: `The edition of ${name} closed${burned ? `: ${destroyed}, and` : ":"} nothing more can be bought.`,
          kind: "artwork",
        };
      }
      case "history_added": {
        const name = artwork(payload.token_id);
        const added = decodeHistoryText(payload.text);
        const link = text(payload.uri);
        return {
          title: `History added — ${name}`,
          sentence: `Added to the history of ${name}: “${added}”${link ? ` (${link})` : ""}.`,
          kind: "artwork",
        };
      }
      case "sale_set": {
        const name = artwork(payload.token_id);
        const from = text(payload.start) ? `, from ${dubaiTime(text(payload.start))}` : "";
        const until = text(payload.end) ? ` until ${dubaiTime(text(payload.end))}` : "";
        const most = count(payload.max_per_wallet);
        const price = count(payload.price);
        return {
          title: `Listed — ${name}`,
          sentence: `${startSentence(name)} listed ${price <= FREE_MUTEZ ? "free" : `at ${priceText(price)}`}${from}${until}${most ? `, up to ${most} per wallet` : ""}.`,
          kind: "artwork",
        };
      }
      case "sale_paused": {
        const name = artwork(payload.token_id);
        const paused = payload.paused === true;
        return {
          title: `${paused ? "Sale paused" : "Sale resumed"} — ${name}`,
          sentence: `The sale of ${name} ${paused ? "is paused" : "resumed"}.`,
          kind: "artwork",
        };
      }
      case "sale_removed": {
        const name = artwork(event.payload);
        return { title: `Listing removed — ${name}`, sentence: `The listing of ${name} was removed.`, kind: "artwork" };
      }
      case "commercial_price_set": {
        const name = artwork(payload.token_id);
        return {
          title: `Rights offered — ${name}`,
          sentence: `The commercial rights of ${name} are offered at ${priceText(count(payload.price))}.`,
          kind: "artwork",
        };
      }
      case "commercial_price_removed": {
        const name = artwork(event.payload);
        return { title: `Rights withdrawn — ${name}`, sentence: `The commercial rights of ${name} are no longer offered.`, kind: "artwork" };
      }
      case "commercial_rights_added": {
        const name = artwork(payload.token_id);
        return {
          title: `Commercial rights added — ${name}`,
          sentence: `${startSentence(who(text(payload.holder)))} received the commercial rights of ${name} for ${priceText(count(payload.paid))}.`,
          kind: "artwork",
        };
      }
      case "tokens_forwarded": {
        const token = text(payload.token);
        const what = token === TEZOS_CONTRACTS.wrappedTez ? wrappedText(count(payload.amount)) : `Royalties in another token (${shortWallet(token)})`;
        return {
          title: "Royalties sent on",
          sentence: `${what} went on from the payout contract to ${who(text(payload.wallet))}.`,
          kind: "artwork",
        };
      }
      case "sold": {
        const name = artwork(payload.token_id);
        const quantity = Math.max(1, count(payload.quantity));
        const paid = count(payload.paid);
        const free = paid <= quantity * FREE_MUTEZ;
        const recipient = text(payload.recipient);
        const buyer = text(payload.buyer);
        return {
          title: `${free ? "Collected" : "Sold"} — ${name}`,
          sentence: `${startSentence(name)}${quantity > 1 ? ` ×${quantity}` : ""} ${free ? "collected free" : `sold for ${priceText(paid)}`}${payload.commercial === true ? " with its commercial rights" : ""}, to ${who(recipient)}${buyer && buyer !== recipient ? `, paid by ${who(buyer)}` : ""}.`,
          kind: "sale",
        };
      }
      case "commercial_rights_sold": {
        const name = artwork(payload.token_id);
        return {
          title: `Rights sold — ${name}`,
          sentence: `The commercial rights of ${name} sold to ${who(text(payload.holder))} for ${priceText(count(payload.paid))}.`,
          kind: "sale",
        };
      }
      default:
        return null;
    }
  }

  return function describe(event: ContractEvent): Described {
    return (
      control(event) ??
      offer(event) ??
      minter(event) ??
      piece(event) ?? {
        title: "Unknown contract event",
        sentence: `${startSentence(contract(event.contract))} emitted “${cut(event.tag, 40)}”, an event this site doesn't know.`,
        kind: "control",
        place: contractPlace(event.contract),
      }
    );
  };
}

/** The Contracts section's row of a contract. */
function contractPlace(address: string): NftFocus {
  if (address === TEZOS_CONTRACTS.collection) return "collection";
  if (address === TEZOS_CONTRACTS.sale) return "sale";
  if (address === TEZOS_CONTRACTS.offers) return "offers-contract";
  if (address === TEZOS_CONTRACTS.payout) return "payout-contract";
  return "contracts";
}

/** One artwork's token panel, its contract's row when the site doesn't have it, or the NFT list for several. */
function artworkPlace(events: ContractEvent[], ctx: WatchAlertContext): string {
  if (events.every((event) => event.tag === "tokens_forwarded")) return adminNftHref("payout-contract");
  const tokens = new Set(events.map(tokenIdOf).filter((id): id is string => id !== null));
  if (tokens.size !== 1) return adminMediaCategoryHref("nft");
  const mediaId = ctx.mediaIds?.get([...tokens][0]!);
  return mediaId ? adminMediaStepHref(mediaId, "media") : adminNftHref("collection");
}

const CONTROL_ROLES = new Set(["admin", "guardian", "payout"]);
const CONTROL_ACTIONS = new Set(["vote", "objection", "changed"]);

function splitTag(tag: string): [string, string] | [null, null] {
  const at = tag.indexOf("_");
  const role = tag.slice(0, at);
  const action = tag.slice(at + 1);
  return at > 0 && CONTROL_ROLES.has(role) && CONTROL_ACTIONS.has(action) ? [role, action] : [null, null];
}

// These three events carry the bare token id; every other artwork event a record with `token_id`.
const BARE_TOKEN_TAGS = new Set(["retired", "sale_removed", "commercial_price_removed"]);

/** The artwork an event is about, as its token id ("3"), or null for an event about no artwork. */
export function tokenIdOf(event: ContractEvent): string | null {
  if (event.tag === "tokens_forwarded") return null; // its token_id is another contract's
  const value = BARE_TOKEN_TAGS.has(event.tag) ? event.payload : record(event.payload).token_id;
  return typeof value === "string" && /^\d+$/.test(value) ? value : null;
}

/** What a sale brought in: nothing for a free one (1 mutez a copy); for an offer a holder accepted, its royalty. */
function paidOf(event: ContractEvent): number {
  const payload = record(event.payload);
  if (event.tag === "offer_accepted") {
    return payload.seller === TEZOS_CONTRACTS.collection ? count(payload.amount) : count(payload.royalty);
  }
  const paid = count(payload.paid);
  return event.tag === "sold" && paid <= Math.max(1, count(payload.quantity)) * FREE_MUTEZ ? 0 : paid;
}

/** An offer's own alert, by its number on this offers contract: the watch and the site's own check raise the same one. */
export const offerAlertKey = (offerId: string | number) => `offer:${TEZOS_CONTRACTS.offers}:${offerId}`;

/** A new offer in words, as its alert says it; `maker` already named (a short address, or whose wallet it is). */
export function offerAlertText(offer: { name: string; amountMutez: number; maker: string; expiry: string }) {
  return {
    title: `Offer — ${offer.name}`,
    sentence: `${startSentence(offer.maker)} offered ${priceText(offer.amountMutez)} for ${offer.name}, until ${dubaiTime(offer.expiry)}.`,
  };
}

/** Several new offers in one message, when a check finds more than MAX_OFFER_ALERTS; each keeps its own alert. */
export function moreOffersMessage(offers: WatchMessage[]): WatchMessage {
  const sentences = offers.map((offer) => offer.lines[0] ?? offer.body);
  return {
    title: `${offers.length} more offers`,
    body: cut(sentences.join(" "), PUSH_BODY_MAX),
    lines: [...sentences, `On ${NETWORK_LABEL[TEZOS_CONTRACTS.network]}.`],
    url: adminNftHref("offers"),
  };
}

/** The alerts for one check's new events, oldest first. */
export function buildWatchAlerts(events: ContractEvent[], ctx: WatchAlertContext): WatchAlerts {
  const describe = describer(ctx);
  const network = NETWORK_LABEL[TEZOS_CONTRACTS.network];
  const operationOf = (event: ContractEvent) =>
    (event.transactionId !== null ? ctx.origins.get(event.transactionId)?.hash : undefined) ?? `event-${event.id}`;

  // A purchase with its rights, or a holder buying them later, adds them to the token in the same operation: the
  // sale already says so.
  const boughtRights = new Set(
    events
      .filter((event) => (event.tag === "sold" && record(event.payload).commercial === true) || event.tag === "commercial_rights_sold")
      .map((event) => `${operationOf(event)}:${tokenIdOf(event)}`)
  );

  // A mint records its royalty for offers in the registration's own operation: the registration already says it's minted.
  const registered = new Set(events.filter((event) => event.tag === "registered").map((event) => `${operationOf(event)}:${tokenIdOf(event)}`));

  const operations = new Map<string, { events: ContractEvent[]; described: Described[] }>();
  const artwork: { event: ContractEvent; described: Described }[] = [];
  const sales: { event: ContractEvent; described: Described }[] = [];
  const offers: KeyedMessage[] = [];

  for (const event of events) {
    if (event.tag === "commercial_rights_added" && boughtRights.has(`${operationOf(event)}:${tokenIdOf(event)}`)) continue;
    if (event.tag === "royalty_set" && registered.has(`${operationOf(event)}:${tokenIdOf(event)}`)) continue;
    // The site's own sale contract says it in its `sold`, the offers contract in its `offer_accepted`; a purchase
    // through any other one is an alert of its own.
    const seller = record(event.payload).seller;
    if (event.tag === "bought" && (seller === TEZOS_CONTRACTS.sale || seller === TEZOS_CONTRACTS.offers)) continue;
    const described = describe(event);
    if (described.kind === "control") {
      const hash = operationOf(event);
      const operation = operations.get(hash) ?? { events: [], described: [] };
      operation.events.push(event);
      operation.described.push(described);
      operations.set(hash, operation);
    } else if (described.kind === "offer") {
      const hash = operationOf(event);
      offers.push({
        key: offerAlertKey(text(record(event.payload).offer_id)),
        message: {
          title: described.title,
          body: cut(described.sentence, PUSH_BODY_MAX),
          lines: [described.sentence, `On ${network}, ${dubaiTime(event.timestamp)}.`],
          link: hash.startsWith("event-") ? undefined : { lead: "The operation on TzKT:", href: explorerUrl(hash) },
          url: adminNftHref("offers"),
        },
      });
    } else {
      (described.kind === "sale" ? sales : artwork).push({ event, described });
    }
  }

  const security: KeyedMessage[] = [];
  const ops = [...operations.entries()];
  const individual = ops.length > MAX_SECURITY_ALERTS ? ops.slice(0, MAX_SECURITY_ALERTS - 1) : ops;
  for (const [hash, operation] of individual) {
    const first = operation.events[0]!;
    const signer = first.transactionId !== null ? ctx.origins.get(first.transactionId)?.signer : null;
    const sentences = operation.described.map((entry) => entry.sentence);
    const message: WatchMessage = {
      title: operation.described[operation.described.length - 1]!.title,
      body: cut(sentences.join(" "), PUSH_BODY_MAX),
      lines: [
        ...sentences,
        `${signer ? `Signed by ${namer(ctx)(signer)}, at` : "At"} ${dubaiTime(first.timestamp)} on ${network}.`,
      ],
      link: hash.startsWith("event-") ? undefined : { lead: "The operation on TzKT:", href: explorerUrl(hash) },
      url: adminNftHref(operation.described[operation.described.length - 1]!.place ?? "contracts"),
    };
    security.push({ key: `op:${hash}`, message });
  }
  if (ops.length > individual.length) {
    const rest = ops.slice(individual.length);
    const lines = rest.map(([, operation]) => `${operation.described[operation.described.length - 1]!.title}: ${operation.described.map((entry) => entry.sentence).join(" ")}`);
    security.push({
      key: `ops:${rest[0]![0]}`,
      message: {
        title: `${rest.length} more contract changes`,
        body: cut(lines.join(" · "), PUSH_BODY_MAX),
        lines: [...lines, `On ${network}. Each one is on TzKT under the contracts' addresses.`],
        url: adminNftHref("wallets"),
      },
    });
  }

  const routine: KeyedMessage[] = [];
  if (artwork.length) {
    const sentences = artwork.map((entry) => entry.described.sentence);
    routine.push({
      key: `artwork:${artwork[0]!.event.id}`,
      message: {
        title: artwork.length === 1 ? artwork[0]!.described.title : `${artwork.length} artwork changes`,
        body: cut(sentences.join(" "), PUSH_BODY_MAX),
        lines: [...sentences, `On ${network}, ${dubaiTime(artwork[artwork.length - 1]!.event.timestamp)}.`],
        url: artworkPlace(artwork.map((entry) => entry.event), ctx),
      },
    });
  }
  if (sales.length) {
    const sentences = sales.map((entry) => entry.described.sentence);
    const total = sales.reduce((sum, entry) => sum + paidOf(entry.event), 0);
    routine.push({
      key: `sales:${sales[0]!.event.id}`,
      message: {
        title: sales.length === 1 ? sales[0]!.described.title : `${sales.length} sales`,
        body: cut(
          sales.length === 1 ? sentences[0]! : `${sales.length} sales${total ? `, ${priceText(total)} in all` : ""}. ${sentences.join(" ")}`,
          PUSH_BODY_MAX
        ),
        lines: [
          ...sentences,
          ...(sales.length > 1 && total ? [`${priceText(total)} in all.`] : []),
          `On ${network}, ${dubaiTime(sales[sales.length - 1]!.event.timestamp)}.`,
        ],
        url: artworkPlace(sales.map((entry) => entry.event), ctx),
      },
    });
  }

  return { security, offers, routine };
}

