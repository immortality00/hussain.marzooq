import { buyCall, buyRightsCall, type ContractCall } from "./contract-calls";
import { FREE_MUTEZ, mutezToTez } from "./mint-fields";
import { remainingCopies, tokenStatus, type TokenChainState, type TokenStatus } from "./token-state";

// A purchase on the sale contract, as plain rules shared by the NFT window and, later, the cart (NFT3g):
// what the chain offers for an artwork now, which lines a collector may send, their exact amounts, and the
// calls that become one wallet approval. Amounts are whole mutez, never fractions of a tez.

/** What the chain offers for one artwork at a moment. */
export type PurchaseTerms = {
  tokenId: number;
  status: TokenStatus;
  /** The listing's price per copy, while it can be collected at it (or soon: a listing not started yet). */
  priceMutez: number | null;
  /** The most copies one purchase may take now: the listing's limit and the copies left. 0 when none. */
  maxQuantity: number;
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

export function purchaseTerms(state: TokenChainState, now: Date): PurchaseTerms {
  const status = tokenStatus(state, now);
  const { edition, sale } = state;
  const open = status === "available" || status === "scheduled";
  const remaining = edition ? remainingCopies(edition) : 0;
  const maxQuantity = status === "available" && sale ? Math.max(0, Math.min(sale.maxPerBuy, remaining ?? sale.maxPerBuy)) : 0;
  const rightsOpen = Boolean(edition && edition.cap === 1 && edition.commercialFloorMutez !== null && !edition.commercial);
  const price = state.commercialPriceMutez;
  const rightsOnSale = rightsOpen && price !== null && !state.salesPaused;
  return {
    tokenId: state.tokenId,
    status,
    priceMutez: open && sale ? sale.priceMutez : null,
    maxQuantity,
    commercialPriceMutez: rightsOnSale && edition?.minted === 0 ? price : null,
    rightsPriceMutez: rightsOnSale && edition !== null && edition.minted >= 1 ? price : null,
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

/** The exact amount a line sends: the copies, and the rights when chosen. Null when it can't be bought. */
export function lineTotalMutez(line: PurchaseLine, terms: PurchaseTerms): number | null {
  if (terms.priceMutez === null) return null;
  if (line.commercial && terms.commercialPriceMutez === null) return null;
  return terms.priceMutez * line.quantity + (line.commercial ? (terms.commercialPriceMutez ?? 0) : 0);
}

/** Why this line can't be sent as it stands, in a collector's words; null when it can. */
export function lineRefusal(line: PurchaseLine, terms: PurchaseTerms): string | null {
  const status = statusRefusal(terms.status);
  if (status) return status;
  if (!Number.isSafeInteger(line.quantity) || line.quantity < 1 || line.quantity > terms.maxQuantity) {
    return terms.maxQuantity === 1 ? "One copy can be bought at a time." : `Up to ${terms.maxQuantity} copies can be bought at once.`;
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
