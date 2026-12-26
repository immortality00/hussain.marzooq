import { dubaiTime } from "@/lib/watch-message";
import { priceText } from "../purchase";
import { artwork, count, record, startSentence, text, who, type ContractEvent, type Told, type WatchAlertContext } from "./context";

// Offers, in his words: a new one, and one that ended without a sale — taken back, declined, or run out.

/** A new offer; `maker` already named (a short address, or whose wallet it is). */
export function offerAlertText(offer: { name: string; amountMutez: number; maker: string; expiry: string }): Told & { line: string } {
  const amount = priceText(offer.amountMutez);
  const until = dubaiTime(offer.expiry);
  return {
    title: `New offer: ${amount} for ${offer.name}`,
    text: `From ${offer.maker}. Accept or decline it in Collections → Offers before ${until}.`,
    line: `${amount} for ${offer.name} from ${offer.maker}, until ${until}.`,
  };
}

export function tellOfferMade(event: ContractEvent, ctx: WatchAlertContext) {
  const payload = record(event.payload);
  return offerAlertText({
    name: artwork(ctx, payload.token_id),
    amountMutez: count(payload.amount),
    maker: who(ctx, text(payload.maker)),
    expiry: text(payload.expiry),
  });
}

export const OFFER_ENDS = ["offer_withdrawn", "offer_declined", "offer_returned"] as const;
export type OfferEnd = (typeof OFFER_ENDS)[number];

const SEVERAL: Record<OfferEnd, (offers: number) => string> = {
  offer_withdrawn: (offers) => `${offers} offers taken back`,
  offer_declined: (offers) => `You declined ${offers} offers`,
  offer_returned: (offers) => `${offers} offers ran out`,
};

/** The offers that ended the same way in one check. */
export function tellOfferEnds(end: OfferEnd, events: ContractEvent[], ctx: WatchAlertContext): { title: string; texts: string[] } {
  const told = events.map((event) => {
    const payload = record(event.payload);
    const name = artwork(ctx, payload.token_id);
    const amount = priceText(count(payload.amount));
    const maker = who(ctx, text(payload.maker));
    const back = `${amount} for ${name} went back to ${maker}.`;
    if (end === "offer_withdrawn") {
      return { title: `Offer for ${name} taken back`, text: `${startSentence(maker)} withdrew the offer of ${amount} and has the money back.`, back };
    }
    if (end === "offer_declined") return { title: `You declined an offer for ${name}`, text: `The ${amount} went back to ${maker}.`, back };
    return { title: `Offer for ${name} ran out`, text: `Nobody accepted it in time, so the ${amount} went back to ${maker}.`, back };
  });
  return told.length === 1
    ? { title: told[0]!.title, texts: [told[0]!.text] }
    : { title: SEVERAL[end](told.length), texts: told.map((offer) => offer.back) };
}
