import { FREE_MUTEZ } from "../mint-fields";
import { priceText } from "../purchase";
import { TEZOS_CONTRACTS } from "../tezos-contracts";
import { wrappedText } from "../wallet-balance";
import {
  artwork,
  contractDetails,
  contractFacts,
  count,
  IN_PAYOUT_WALLET,
  outsideName,
  record,
  startSentence,
  text,
  tokenKey,
  who,
  type ContractEvent,
  type Told,
  type WatchAlertContext,
} from "./context";

// Money coming in, in his words: a sale, an offer accepted, commercial rights sold, and royalties that arrived in a
// token instead of tez.

/** What a sale brought him: nothing for a free one (1 mutez a copy); for an offer a holder accepted, its royalty. */
export function broughtIn(event: ContractEvent): number {
  const payload = record(event.payload);
  if (event.tag === "offer_accepted") {
    return payload.seller === TEZOS_CONTRACTS.collection ? count(payload.amount) : count(payload.royalty);
  }
  const paid = count(payload.paid);
  return event.tag === "sold" && paid <= Math.max(1, count(payload.quantity)) * FREE_MUTEZ ? 0 : paid;
}

function sold(event: ContractEvent, ctx: WatchAlertContext): Told & { line: string } {
  const payload = record(event.payload);
  const name = artwork(ctx, payload.token_id);
  const quantity = Math.max(1, count(payload.quantity));
  const several = quantity > 1;
  const free = broughtIn(event) === 0;
  const rights = payload.commercial === true;
  const recipient = text(payload.recipient);
  const buyer = text(payload.buyer) || recipient;
  const price = priceText(count(payload.paid));
  const copies = several ? `${quantity} copies of ${name}` : startSentence(name);
  const bought = `${startSentence(who(ctx, buyer))} ${free ? "took" : "bought"} ${several ? "them" : "it"}${rights ? " with the commercial rights" : ""}${buyer === recipient ? "" : ` for ${who(ctx, recipient)}`}.`;
  return free
    ? {
        title: several ? `${quantity} free copies of ${name} collected` : `${copies} was collected for free`,
        text: bought,
        line: `${copies} collected for free by ${who(ctx, recipient)}.`,
      }
    : {
        title: `${copies} sold${rights ? " with rights" : ""} for ${price}`,
        text: `${bought} ${IN_PAYOUT_WALLET}`,
        line: `${copies} sold for ${price}${rights ? " with the commercial rights" : ""} to ${who(ctx, recipient)}.`,
      };
}

function offerAccepted(event: ContractEvent, ctx: WatchAlertContext): Told & { line: string } {
  const payload = record(event.payload);
  const name = artwork(ctx, payload.token_id);
  const price = priceText(count(payload.amount));
  const maker = who(ctx, text(payload.maker));
  const seller = text(payload.seller);
  if (seller === TEZOS_CONTRACTS.collection) {
    return {
      title: `${startSentence(name)} sold for ${price}`,
      text: `You accepted the offer of ${maker}. ${IN_PAYOUT_WALLET}`,
      line: `${startSentence(name)} sold for ${price} to ${maker}, whose offer you accepted.`,
    };
  }
  const royalty = count(payload.royalty);
  const mine = ctx.names.get(seller);
  const share = royalty ? priceText(royalty) : null;
  return mine
    ? {
        title: `Your copy of ${name} sold for ${price}`,
        text: `${startSentence(mine)} accepted the offer of ${maker}. ${priceText(count(payload.amount) - royalty)} is in that wallet${share ? `, and your royalty of ${share} is in your payout wallet` : ""}.`,
        line: `Your own copy of ${name} sold for ${price} to ${maker}.`,
      }
    : {
        title: `A collector sold ${name} for ${price}`,
        text: `${startSentence(who(ctx, seller))} accepted the offer of ${maker}.${share ? ` Your royalty of ${share} is in your payout wallet.` : ""}`,
        line: `A collector sold ${name} for ${price}${share ? `, with a royalty of ${share} for you` : ""}.`,
      };
}

function rightsSold(event: ContractEvent, ctx: WatchAlertContext): Told & { line: string } {
  const payload = record(event.payload);
  const name = artwork(ctx, payload.token_id);
  const price = priceText(count(payload.paid));
  const holder = who(ctx, text(payload.holder));
  return {
    title: `Rights of ${name} sold for ${price}`,
    text: `${startSentence(holder)} owns it and bought its commercial rights too. ${IN_PAYOUT_WALLET}`,
    line: `The commercial rights of ${name} sold for ${price} to ${holder}.`,
  };
}

/** The sales one check found, in one message. */
export function tellSales(events: ContractEvent[], ctx: WatchAlertContext): { title: string; texts: string[] } {
  const told = events.map((event) =>
    event.tag === "offer_accepted" ? offerAccepted(event, ctx) : event.tag === "commercial_rights_sold" ? rightsSold(event, ctx) : sold(event, ctx)
  );
  if (told.length === 1) return { title: told[0]!.title, texts: [told[0]!.text] };
  const total = events.reduce((sum, event) => sum + broughtIn(event), 0);
  return {
    title: total ? `${told.length} sales, ${priceText(total)} for you` : `${told.length} artworks collected for free`,
    texts: [...told.map((sale) => sale.line), ...(total ? [`All ${priceText(total)} is in your payout wallet.`] : [])],
  };
}

function amountOf(amount: number, decimals: number): string {
  const value = amount / 10 ** decimals;
  return value.toLocaleString("en-US", { maximumFractionDigits: Math.min(decimals, 8), useGrouping: true });
}

/** Royalties paid in a token: the payout contract passes only tez on by itself, so they arrive when they are sent on. */
export function tellRoyalties(event: ContractEvent, ctx: WatchAlertContext): Told {
  const payload = record(event.payload);
  const token = text(payload.token);
  const amount = count(payload.amount);
  if (token === TEZOS_CONTRACTS.wrappedTez) {
    return {
      title: `${wrappedText(amount)} in royalties arrived`,
      text: "It's in your payout wallet. It came from a sale on objkt, paid in oXTZ (1 oXTZ is worth 1 XTZ).",
      place: "payout-contract",
    };
  }
  const facts = ctx.tokens?.get(tokenKey(token, typeof payload.token_id === "string" ? payload.token_id : null));
  const unit = outsideName(facts?.symbol) || outsideName(facts?.name);
  return unit
    ? {
        title: `${amountOf(amount, facts!.decimals)} ${unit} in royalties arrived`,
        text: `It's in your payout wallet. It came from a sale paid in ${outsideName(facts!.name) || unit}, a token that isn't XTZ.`,
        ...contractDetails(token),
        place: "payout-contract",
      }
    : {
        title: "Royalties in another token arrived",
        text: `They're in your payout wallet. The site can't name the token. ${contractFacts(ctx, token, "Its contract")}`,
        ...contractDetails(token),
        place: "payout-contract",
      };
}
