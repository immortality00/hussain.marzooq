import { cut, dubaiTime, several, type WatchMessage, PUSH_BODY_MAX } from "@/lib/watch-message";
import type { StoredMarketOffer, OfferCurrency } from "../market-offers";
import { marketplaceName, type MarketEvent } from "../history";
import { mutezToTez } from "../mint-fields";
import { shortWallet } from "../tezos-contracts";
import { timeLine } from "../watch-alerts";
import { artworkName, startSentence } from "./context";

// What happens to his artworks on objkt and the other marketplaces, in his words (NFT3k): an offer a collector made
// there, and a sale between collectors, which pays him a royalty.

/** An offer on objkt with what its message needs. `title` null: an artwork nobody can name; `tokenId` null: any artwork. */
export type MarketOfferNews = Pick<StoredMarketOffer, "id" | "tokenId" | "maker" | "amountMutez" | "currency" | "expiry"> & {
  title: string | null;
  /** Copies his admin wallet holds itself: what it can accept the offer for. */
  mine: number;
};

const money = (mutez: number, currency: OfferCurrency | null) => `${mutezToTez(mutez)} ${currency ?? "XTZ"}`;
const nameOf = (names: Map<string, string>, address: string | null) => (address ? (names.get(address) ?? shortWallet(address)) : "a collector");

const until = (expiry: string | null) => (expiry ? ` before ${dubaiTime(expiry)}` : "");

export function tellMarketOffer(offer: MarketOfferNews, names: Map<string, string>): { title: string; text: string; line: string } {
  const amount = money(offer.amountMutez, offer.currency);
  const maker = nameOf(names, offer.maker);
  if (offer.tokenId === null) {
    return {
      title: `New offer on objkt: ${amount} for any of your artworks`,
      text: `From ${maker}. Whoever holds a copy of any artwork in your collection can accept it on objkt${until(offer.expiry)}. It doesn't show on your site.`,
      line: `${amount} for any artwork, from ${maker}.`,
    };
  }
  const name = artworkName(offer.title, offer.tokenId);
  const whoCan =
    offer.mine > 0
      ? `Your admin wallet holds a copy: accept it in Collections → Offers${until(offer.expiry)}, or leave it.`
      : `Only a collector who holds a copy can accept it, on your site or on objkt${until(offer.expiry)}. You get your royalty if one does.`;
  return {
    title: `New offer on objkt: ${amount} for ${name}`,
    text: `From ${maker}. ${whoCan}`,
    line: `${amount} for ${name} from ${maker}.`,
  };
}

/** A sale on a marketplace, with the artwork's name and what its operation paid him; null when that couldn't be read. */
export type MarketSale = MarketEvent & { tokenId: string; title: string | null; royalty: { tezMutez: number; wrappedMutez: number } | null };

function tellSale(sale: MarketSale, names: Map<string, string>, alone: boolean): { title: string; text: string } {
  const name = artworkName(sale.title, sale.tokenId);
  const copies = (sale.amount ?? 1) > 1 ? `${sale.amount} copies of ${name}` : name;
  const price = sale.priceMutez === null ? "" : ` for ${money(sale.priceMutez, sale.wrapped ? "oXTZ" : "XTZ")}`;
  const seller = nameOf(names, sale.from);
  const title = `${startSentence(copies)} sold on ${marketplaceName(sale.marketplace)}${price}`;
  return { title, text: `${startSentence(seller)} sold ${alone ? "it" : copies} to ${nameOf(names, sale.to)}${alone ? "" : price}.` };
}

/** Where the royalties of these sales are: tez goes straight to the payout wallet; oXTZ stays in the payout contract,
 * whose own alert says how it goes on from there. */
function royaltyText(sales: MarketSale[]): string {
  // One operation can hold several sales: what it paid counts once.
  const byOperation = new Map(sales.map((sale) => [sale.hash, sale.royalty]));
  const paid = [...byOperation.values()].filter((royalty) => royalty !== null);
  const tez = paid.reduce((sum, { tezMutez }) => sum + tezMutez, 0);
  const wrapped = paid.reduce((sum, { wrappedMutez }) => sum + wrappedMutez, 0);
  const parts = [
    ...(tez ? [`${money(tez, "XTZ")} is in your payout wallet`] : []),
    ...(wrapped ? [`${money(wrapped, "oXTZ")} is in your payout contract`] : []),
  ];
  if (parts.length) return `Your royalty of ${parts.join(", and ")}.`;
  return paid.length === byOperation.size ? `${sales.length > 1 ? "They" : "It"} paid you no royalty.` : "";
}

/** The sales one check found, in one message. */
export function marketSalesMessage(sales: MarketSale[], names: Map<string, string>, url: string): WatchMessage {
  const royalty = royaltyText(sales);
  const told = sales.map((sale) => tellSale(sale, names, sales.length === 1));
  const said = told.map(({ title, text }) => ({ title, said: text }));
  const places = new Set(sales.map((sale) => marketplaceName(sale.marketplace)));
  const [one] = told;
  const lines = [...told.map(({ text }) => text), ...(royalty ? [royalty] : [])];
  const at = timeLine(sales[sales.length - 1]!.timestamp);
  return {
    title: sales.length === 1 ? one!.title : `${sales.length} sales on ${places.size === 1 ? [...places][0] : "marketplaces"}`,
    body: cut(sales.length === 1 ? lines.join(" ") : several([...said, ...(royalty ? [{ title: "Royalties", said: royalty }] : [])]), PUSH_BODY_MAX),
    lines: [...lines, at],
    url,
  };
}
