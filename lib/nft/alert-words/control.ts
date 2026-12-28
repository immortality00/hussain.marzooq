import type { NftFocus } from "@/lib/admin-links";
import { cut } from "@/lib/watch-message";
import { priceText } from "../purchase";
import { shortWallet, TEZOS_CONTRACTS } from "../tezos-contracts";
import {
  artwork,
  contractDetails,
  contractFacts,
  count,
  IN_PAYOUT_WALLET,
  joined,
  later,
  onceSelling,
  record,
  SALE_ROW,
  SELLERS,
  startSentence,
  text,
  who,
  type ContractEvent,
  type Told,
  type WatchAlertContext,
} from "./context";

// Who controls the contracts, in his words: the votes for a new wallet, the contracts allowed to sell his art (their
// "minters"), pausing every sale, and anything sold by a contract outside his site. One operation is told once: the same
// vote on all four contracts is one vote.

const HOUR_MS = 60 * 60_000;
// The contracts' own durations (control.py): a lone vote waits 48 hours, a vote counts for 9 days, and a change both
// wallets approved stays open for 7.
const ALONE_AFTER_MS = 48 * HOUR_MS;
const VOTE_COUNTS_MS = 9 * 24 * HOUR_MS;
const APPROVAL_OPEN_MS = 7 * 24 * HOUR_MS;

const WALLETS = "Collections → Wallets";

type Role = "admin" | "guardian" | "payout";
type Action = "vote" | "objection" | "changed";
const ROLES = new Set(["admin", "guardian", "payout"]);
const ACTIONS = new Set(["vote", "objection", "changed"]);

const voter = (byAdmin: boolean) => (byAdmin ? "your admin wallet" : "your guardian wallet");

/** "your sale contract", or "all four of your contracts". */
function over(ctx: WatchAlertContext, events: ContractEvent[]): string {
  const { collection, sale, payout, offers } = TEZOS_CONTRACTS;
  const contracts = [...new Set(events.map((event) => event.contract))];
  if ([collection, sale, payout, offers].every((address) => contracts.includes(address))) return "all four of your contracts";
  return joined(contracts.map((address) => who(ctx, address)));
}

function roleOf(tag: string): { role: Role; action: Action } | null {
  const at = tag.indexOf("_");
  const role = tag.slice(0, at);
  const action = tag.slice(at + 1);
  return at > 0 && ROLES.has(role) && ACTIONS.has(action) ? { role: role as Role, action: action as Action } : null;
}

function tellRole(role: Role, action: Action, events: ContractEvent[], ctx: WatchAlertContext): Told {
  const [event] = events as [ContractEvent, ...ContractEvent[]];
  const wallet = `${role} wallet`;
  const contracts = over(ctx, events);
  const payload = record(event.payload);

  if (action === "vote") {
    const candidate = text(payload.candidate);
    const byAdmin = payload.by_admin === true;
    const aim =
      role === "payout"
        ? `send all your sales and royalties to ${shortWallet(candidate)}`
        : `make ${shortWallet(candidate)} the ${wallet} of ${contracts}`;
    const more = [`Its full address: ${candidate}`];
    return payload.approved === true
      ? {
          title: `New ${wallet} approved`,
          text: `Both your wallets voted to ${aim}. Nothing changes until that wallet takes over: connect it in ${WALLETS} before ${later(event.timestamp, APPROVAL_OPEN_MS)}.`,
          more,
          place: role,
        }
      : {
          title: `Vote for a new ${wallet}`,
          text: `${startSentence(voter(byAdmin))} voted to ${aim}. It can take over from ${later(event.timestamp, ALONE_AFTER_MS)} unless ${voter(!byAdmin)} objects. Not you? Object now in ${WALLETS} with ${voter(!byAdmin)}.`,
          more,
          place: role,
        };
  }
  if (action === "objection") {
    return {
      title: `New ${wallet} refused`,
      text: `${startSentence(voter(event.payload === true))} objected to a new ${wallet}${role === "payout" ? "" : ` for ${contracts}`}. Until ${later(event.timestamp, VOTE_COUNTS_MS)} your ${wallet} can only change if both your wallets vote for the same new one.`,
      place: role,
    };
  }
  // Its address, never its new name: the chain already says it is "your admin wallet".
  const address = text(event.payload);
  return {
    title: `Your ${wallet} has changed`,
    text:
      role === "payout"
        ? `All your sales and royalties now go to ${shortWallet(address)}. Not you? Pause all sales now in ${SALE_ROW}.`
        : `${shortWallet(address)} is now the ${wallet} of ${contracts}. Not you? Pause all sales now in ${SALE_ROW} with ${voter(role === "guardian")}.`,
    more: [`Its full address: ${address}`],
    place: role,
  };
}

// What the site's two selling contracts are for: what works once one may sell, and what stops once it may not.
const SITE_SELLERS: Record<string, { works: string; stops: string }> = {
  [TEZOS_CONTRACTS.sale]: { works: "Collectors can buy on your site", stops: "Nobody can buy on your site" },
  [TEZOS_CONTRACTS.offers]: {
    works: "You can accept offers for copies your collection holds",
    stops: "You can't accept offers for copies your collection holds",
  },
};

const NOT_THAT_WALLET = `Not you? Someone else has that wallet: vote a new one in with your other wallet, in ${WALLETS}.`;

/** A contract being allowed to sell his art, or no longer. */
function tellSeller(minter: string, events: ContractEvent[], ctx: WatchAlertContext, signer: string | null): Told {
  const site = SITE_SELLERS[minter];
  const name = who(ctx, minter);
  const facts = site ? "" : ` ${contractFacts(ctx, minter)}`;
  const details = site ? {} : contractDetails(minter);
  const place: NftFocus = "minters";
  const vote = events.find((event) => event.tag === "minter_vote");
  const added = events.some((event) => event.tag === "minter_added");
  const byAdmin = record(events[0]!.payload).by_admin === true;

  if (added) {
    const how = vote ? "Both your wallets voted for it." : "One of your wallets voted for it, and the other didn't object for 48 hours.";
    return site
      ? { title: `${startSentence(name)} can sell your art`, text: `${how} ${site.works}${onceSelling(ctx, minter)}.`, place }
      : {
          title: "An outside contract can sell your art",
          text: `${how} Didn't add it yourself? Remove it now in ${SELLERS}.${facts}`,
          ...details,
          place,
        };
  }
  if (vote) {
    const from = `from ${later(vote.timestamp, ALONE_AFTER_MS)} unless ${voter(!byAdmin)} objects`;
    return site
      ? {
          title: `Vote for ${name}`,
          text: `${startSentence(voter(byAdmin))} voted to let it sell your art. It can start ${from}, or at once if that wallet votes for it too.`,
          place,
        }
      : {
          title: "Vote for an outside contract",
          text: `${startSentence(voter(byAdmin))} voted to let a contract outside your site sell your art, ${from}. Not you? Object now in ${SELLERS} with ${voter(!byAdmin)}.${facts}`,
          ...details,
          place,
        };
  }
  if (events[0]!.tag === "minter_objection") {
    const objected = `${startSentence(voter(byAdmin))} objected to`;
    return site
      ? { title: `${startSentence(name)} was refused`, text: `${objected} it selling your art.`, place }
      : { title: "Outside contract refused", text: `${objected} a contract outside your site selling your art.${facts}`, ...details, place };
  }
  const by = signer ? `${startSentence(who(ctx, signer))} removed it.` : "It was removed.";
  return site
    ? { title: `${startSentence(name)} can't sell any more`, text: `${by} ${site.stops} until it is voted in again. ${NOT_THAT_WALLET}`, place }
    : { title: "An outside contract was removed", text: `${by} It can't sell your art any more.${facts}`, ...details, place };
}

/** Pause all sales switches the sale contract and the offers contract in one approval. */
function tellPause(events: ContractEvent[], ctx: WatchAlertContext, signer: string | null): Told {
  const paused = events[0]!.payload === true;
  const sales = events.some((event) => event.contract !== TEZOS_CONTRACTS.offers);
  const offers = events.some((event) => event.contract === TEZOS_CONTRACTS.offers);
  const by = (done: string) => (signer ? `${startSentence(who(ctx, signer))} ${done} them.` : `They were ${done}.`);
  const place: NftFocus = "sale";
  if (!paused) {
    const once = onceSelling(ctx, TEZOS_CONTRACTS.sale);
    const buy = once ? `make offers, and buy${once}` : "buy and make offers";
    const open = sales && offers ? buy : sales ? `buy again${once}` : "make offers again";
    return { title: sales ? "All sales are open again" : "Offers are open again", text: `${by("resumed")} Collectors can ${open}.`, place };
  }
  const shut = sales && offers ? "Nobody can buy your art or make an offer" : sales ? "Nobody can buy your art" : "Nobody can make an offer, and none can be accepted,";
  return {
    title: sales ? "All sales are paused" : "Offers are paused",
    text: `${by("paused")} ${shut} until your admin wallet resumes them in ${SALE_ROW}. ${NOT_THAT_WALLET}`,
    place,
  };
}

/** A copy, or an artwork's commercial rights, sold by a contract that isn't the site's: only one he let in can. */
function tellOutsideSale(event: ContractEvent, ctx: WatchAlertContext): Told {
  const payload = record(event.payload);
  const name = artwork(ctx, payload.token_id);
  const price = priceText(count(payload.paid));
  if (event.tag === "commercial_rights_added") {
    return {
      title: `Rights of ${name} sold outside your site`,
      text: `${startSentence(who(ctx, text(payload.holder)))} got its commercial rights for ${price} through a contract outside your site. ${IN_PAYOUT_WALLET} Didn't let one in yourself? Remove it now in ${SELLERS}.`,
      place: "minters",
    };
  }
  const seller = text(payload.seller);
  const quantity = Math.max(1, count(payload.quantity));
  const got = `${quantity > 1 ? `${quantity} copies` : "a copy"}${payload.commercial === true ? " with the commercial rights" : ""}`;
  return {
    title: `${startSentence(name)} sold by an outside contract`,
    text: `${startSentence(who(ctx, text(payload.recipient)))} got ${got} for ${price}. ${IN_PAYOUT_WALLET} Didn't let this contract in yourself? Remove it now in ${SELLERS}. ${contractFacts(ctx, seller)}`,
    ...contractDetails(seller),
    place: "minters",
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

/** An event no version of his contracts sends (test/nft/alert-words.test.ts lists them all). */
const tellUnknown = (event: ContractEvent, ctx: WatchAlertContext): Told => ({
  title: `${startSentence(who(ctx, event.contract))} did something new`,
  text: `It recorded “${cut(event.tag, 40)}”, which your site has no words for yet. Open the operation on TzKT to see what it did.`,
  place: contractPlace(event.contract),
});

/** The contract a "minter" event is about. */
const minterOf = (event: ContractEvent) => (typeof event.payload === "string" ? event.payload : text(record(event.payload).minter));

/** What makes two events of one operation the same news. */
function newsKey(event: ContractEvent): string {
  const role = roleOf(event.tag);
  if (role) return `${event.tag}:${JSON.stringify(event.payload)}`;
  if (event.tag === "minter_vote" || event.tag === "minter_added") return `seller:${minterOf(event)}`;
  if (event.tag === "all_paused") return `paused:${String(event.payload)}`;
  return `event:${event.id}`;
}

/** One operation's control events, each piece of news once. `signer`: the wallet that signed it. */
export function tellControl(events: ContractEvent[], ctx: WatchAlertContext, signer: string | null): Told[] {
  const news = new Map<string, ContractEvent[]>();
  for (const event of events) {
    const key = newsKey(event);
    news.set(key, [...(news.get(key) ?? []), event]);
  }
  return [...news.values()].map((group) => {
    const event = group[0]!;
    const role = roleOf(event.tag);
    if (role) return tellRole(role.role, role.action, group, ctx);
    if (event.tag.startsWith("minter_") && minterOf(event)) return tellSeller(minterOf(event), group, ctx, signer);
    if (event.tag === "all_paused") return tellPause(group, ctx, signer);
    if (event.tag === "bought" || event.tag === "commercial_rights_added") return tellOutsideSale(event, ctx);
    return tellUnknown(event, ctx);
  });
}
