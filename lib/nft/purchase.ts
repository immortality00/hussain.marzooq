import { countOf } from "@/lib/plural";
import { buyCall, buyRightsCall, type ContractCall } from "./contract-calls";
import { FREE_MUTEZ, mutezToTez } from "./mint-fields";
import { remainingCopies, tokenStatus, type TokenChainState, type TokenStatus } from "./token-state";

// A purchase (the collection's `buy`, naming the sale contract), as plain rules shared by the NFT window and the cart:
// what the chain offers for an artwork now, which lines a collector may send, their exact amounts, and the
// calls that become one wallet approval. Amounts are whole mutez, never fractions of a tez.

/** What the chain offers for one artwork at a moment. */
export type PurchaseTerms = {
  tokenId: number;
  status: TokenStatus;
  /** The listing's price per copy, while it can be collected at it (or soon: a listing not started yet). */
  priceMutez: number | null;
  /**
   * The most copies a purchase may take now: what the wallet may still collect under the listing's limit per
   * wallet (the whole limit while the wallet isn't known), and the copies left. 0 when none.
   */
  maxQuantity: number;
  /** The listing's limit: the most copies one wallet may buy of the artwork, over all its purchases. */
  perWallet: number | null;
  /** Copies the wallet has already bought of it here; null while the wallet isn't known. */
  bought: number | null;
  /** Copies left in the edition; null for an open edition. */
  left: number | null;
  /** A 1/1's commercial rights, sold with its copy: offered, priced, not yet sold. */
  commercialPriceMutez: number | null;
  /** The same rights for the wallet already holding the 1/1. */
  rightsPriceMutez: number | null;
  start: string | null;
  /** The earlier of the listing's end and the edition's. */
  end: string | null;
};

/** One artwork in a purchase. */
export type PurchaseLine = { tokenId: number; quantity: number; commercial: boolean };

const earliest = (a: string | null, b: string | null) => (!a ? b : !b ? a : Date.parse(a) <= Date.parse(b) ? a : b);

/**
 * What the chain offers for an artwork at `now`. `bought`: the copies the collector's wallet has bought of it on
 * the sale contract, when the wallet is known (the contract counts every purchase the buying wallet makes).
 */
export function purchaseTerms(state: TokenChainState, now: Date, bought: number | null = null): PurchaseTerms {
  const status = tokenStatus(state, now);
  const { edition, sale } = state;
  const open = status === "available" || status === "scheduled";
  const remaining = edition ? remainingCopies(edition) : 0;
  const room = sale ? Math.max(0, sale.maxPerWallet - (bought ?? 0)) : 0;
  const maxQuantity = status === "available" && sale ? Math.max(0, Math.min(room, remaining ?? room)) : 0;
  const rightsOpen = Boolean(edition && edition.cap === 1 && edition.commercialFloorMutez !== null && !edition.commercial);
  const price = state.commercialPriceMutez;
  const rightsOnSale = rightsOpen && price !== null && !state.salesPaused;
  return {
    tokenId: state.tokenId,
    status,
    priceMutez: open && sale ? sale.priceMutez : null,
    maxQuantity,
    perWallet: sale?.maxPerWallet ?? null,
    bought,
    left: remaining,
    commercialPriceMutez: rightsOnSale && edition?.sold === 0 ? price : null,
    rightsPriceMutez: rightsOnSale && edition !== null && edition.sold >= 1 ? price : null,
    start: sale?.start ?? null,
    end: earliest(sale?.end ?? null, edition?.mintEnd ?? null),
  };
}

/** A price as text: Free for the 1 mutez a free artwork is listed at, else the tez with its code. */
export function priceText(mutez: number): string {
  return mutez <= FREE_MUTEZ ? "Free" : `${mutezToTez(mutez)} XTZ`;
}

/** Why it can't be bought now, in a collector's words; null when it can. */
export function statusRefusal(status: TokenStatus): string | null {
  switch (status) {
    case "available":
      return null;
    case "sold-out":
      return "Sold out.";
    case "ended":
      return "This sale has ended.";
    case "paused":
      return "This sale is paused.";
    case "scheduled":
      return "This sale hasn't started yet.";
    case "not-listed":
      return "This artwork isn't on sale yet.";
    case "retired":
      return "This artwork is no longer available.";
  }
}

/** Whether the known wallet has bought as many copies as one wallet may. */
export const limitReached = (terms: PurchaseTerms) =>
  terms.perWallet !== null && terms.bought !== null && terms.bought >= terms.perWallet;

/** The wallet at its limit, in a collector's words. */
function limitRefusal(perWallet: number): string {
  return perWallet === 1 ? "One per wallet, and this wallet has collected it." : `This wallet has collected its limit of ${perWallet}.`;
}

/** Why it can't be bought now by this wallet, in a collector's words: the sale's state or the wallet's limit. */
export function buyRefusal(terms: PurchaseTerms): string | null {
  return statusRefusal(terms.status) ?? (limitReached(terms) ? limitRefusal(terms.perWallet ?? 0) : null);
}

/**
 * The limit per wallet as the Buy panel shows it beside the copies: the listing's limit while the wallet isn't
 * known, else what it may still collect. Null for a single copy (one is all there is) or when it can't be bought.
 */
export function walletLimitText(terms: PurchaseTerms): string | null {
  if (terms.status !== "available" || terms.perWallet === null || terms.left === 1) return null;
  if (terms.bought === null) return terms.perWallet === 1 ? "One per wallet." : `Up to ${terms.perWallet} per wallet.`;
  if (limitReached(terms)) return limitRefusal(terms.perWallet);
  return terms.bought === 0 ? `Up to ${terms.perWallet} per wallet.` : `You can collect ${terms.perWallet - terms.bought} more.`;
}

/** The exact amount a line sends: the copies, and the rights when chosen. Null when it can't be bought. */
export function lineTotalMutez(line: PurchaseLine, terms: PurchaseTerms): number | null {
  if (terms.priceMutez === null) return null;
  if (line.commercial && terms.commercialPriceMutez === null) return null;
  return terms.priceMutez * line.quantity + (line.commercial ? (terms.commercialPriceMutez ?? 0) : 0);
}

/** Why this line can't be sent as it stands, in a collector's words; null when it can. */
export function lineRefusal(line: PurchaseLine, terms: PurchaseTerms): string | null {
  const refusal = buyRefusal(terms);
  if (refusal) return refusal;
  if (!Number.isSafeInteger(line.quantity) || line.quantity < 1 || line.quantity > terms.maxQuantity) {
    const max = terms.maxQuantity;
    if (terms.left !== null && max === terms.left && max < (terms.perWallet ?? max) - (terms.bought ?? 0)) {
      return `Only ${countOf(max, "copy", "copies")} left.`;
    }
    if (terms.bought) return `This wallet can collect ${max} more.`;
    return max === 1 ? "One per wallet." : `Up to ${max} per wallet.`;
  }
  if (line.commercial && terms.commercialPriceMutez === null) return "Its commercial rights aren't on sale right now.";
  if (line.commercial && line.quantity !== 1) return "Commercial rights come with one copy.";
  return null;
}

/**
 * What changed between the terms a collector saw and the chain's, for the line they chose: the price, the
 * rights' price, the copies they may take, or the sale itself. Null when they can buy as they chose.
 */
export function termsChange(line: PurchaseLine, seen: PurchaseTerms, now: PurchaseTerms): string | null {
  const refusal = statusRefusal(now.status);
  if (refusal) return refusal;
  if (now.priceMutez !== seen.priceMutez && now.priceMutez !== null) return `The price is now ${priceText(now.priceMutez)}.`;
  if (line.commercial && now.commercialPriceMutez !== seen.commercialPriceMutez) {
    return now.commercialPriceMutez === null
      ? "Its commercial rights aren't on sale right now."
      : `Its commercial rights are now ${priceText(now.commercialPriceMutez)}.`;
  }
  if (line.quantity > now.maxQuantity) return lineRefusal(line, now);
  return null;
}

/** The calls of a purchase, one per line, each sending exactly its amount; the copies go to the buyer. */
export function purchaseCalls(lines: { line: PurchaseLine; terms: PurchaseTerms }[], buyer: string): ContractCall[] {
  return lines.map(({ line, terms }) => {
    const refusal = lineRefusal(line, terms);
    const amountMutez = lineTotalMutez(line, terms);
    if (refusal || amountMutez === null) throw new Error(refusal ?? "This artwork can't be bought now.");
    return buyCall({ tokenId: line.tokenId, quantity: line.quantity, recipient: buyer, commercial: line.commercial, amountMutez });
  });
}

/** The holder's later purchase of a 1/1's commercial rights, at exactly their price. */
export function rightsCall(terms: PurchaseTerms): ContractCall {
  if (terms.rightsPriceMutez === null) throw new Error("Its commercial rights aren't on sale right now.");
  return buyRightsCall(terms.tokenId, terms.rightsPriceMutez);
}
