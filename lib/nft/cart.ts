import { lineRefusal, lineTotalMutez, type PurchaseLine, type PurchaseTerms } from "./purchase";

// The cart (NFT3g): several artworks minted here, collected in one wallet approval — one `buy` per artwork, each at
// its exact amount, in one operation group that the chain applies whole or not at all. A cart line names the
// artwork and the collector's choice only, never a price: every amount comes from the chain at checkout.

/**
 * The most artworks in one cart. The chain would take about 60 purchases in one approval (one `buy` uses
 * 9,000–17,500 gas of an operation group's 1,040,000, measured on Shadownet 2026-12-11); ten keeps the wallet's
 * confirmation readable (Crossmint caps an order at 15, Crypto.com a cart at 20).
 */
export const CART_LIMIT = 10;

/** One artwork in the cart: its media id, the copies, and whether its commercial rights come with it. */
export type CartLine = { id: string; quantity: number; commercial: boolean };

const ID = /^[0-9a-f]{24}$/i;
const MAX_COPIES = 10_000;

const lineOf = (value: unknown): CartLine | null => {
  if (!value || typeof value !== "object") return null;
  const { id, quantity, commercial } = value as Record<string, unknown>;
  if (typeof id !== "string" || !ID.test(id)) return null;
  if (typeof quantity !== "number" || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > MAX_COPIES) return null;
  return { id: id.toLowerCase(), quantity, commercial: commercial === true };
};

/** A stored cart as its lines: anything not in their shape is dropped, an artwork appears once, ten at most. */
export function parseCart(raw: unknown): CartLine[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const lines: CartLine[] = [];
  for (const entry of raw) {
    const line = lineOf(entry);
    if (!line || seen.has(line.id)) continue;
    seen.add(line.id);
    lines.push(line);
    if (lines.length === CART_LIMIT) break;
  }
  return lines;
}

export type CartAdd = { lines: CartLine[]; added: boolean };

/**
 * Adds an artwork, or — when it is already in — makes its line the new choice (one line per artwork). A full cart
 * takes nothing new (`added` false).
 */
export function addToCart(lines: CartLine[], line: CartLine): CartAdd {
  const valid = lineOf(line);
  if (!valid) return { lines, added: false };
  if (lines.some((entry) => entry.id === valid.id)) {
    return { lines: lines.map((entry) => (entry.id === valid.id ? valid : entry)), added: true };
  }
  if (lines.length >= CART_LIMIT) return { lines, added: false };
  return { lines: [...lines, valid], added: true };
}

export const removeFromCart = (lines: CartLine[], ids: string[]) => lines.filter((line) => !ids.includes(line.id));

/** A line's copies or its rights choice changed in the cart window. */
export function changeLine(lines: CartLine[], id: string, change: Partial<Pick<CartLine, "quantity" | "commercial">>): CartLine[] {
  return lines.map((line) => {
    if (line.id !== id) return line;
    return lineOf({ ...line, ...change }) ?? line;
  });
}

/** A cart line against what the chain offers for its artwork: what it would send, or why it is left out. */
export type LineCheck = {
  line: CartLine;
  /** The purchase as it would be sent: the copies kept within what the listing allows now. */
  purchase: PurchaseLine | null;
  totalMutez: number | null;
  /** Why it can't be bought as it stands, in a collector's words; null when it can. */
  refusal: string | null;
};

/** The copies a line asks for, kept within 1 and what the listing allows now (a limit lowered since it was added). */
export const copiesFor = (line: CartLine, terms: PurchaseTerms) => Math.min(line.quantity, Math.max(1, terms.maxQuantity));

export function checkLine(line: CartLine, terms: PurchaseTerms | null): LineCheck {
  if (!terms) return { line, purchase: null, totalMutez: null, refusal: "This artwork is no longer available." };
  const purchase: PurchaseLine = {
    tokenId: terms.tokenId,
    quantity: line.commercial ? 1 : copiesFor(line, terms),
    commercial: line.commercial,
  };
  const refusal = lineRefusal(purchase, terms);
  return { line, purchase, totalMutez: refusal ? null : lineTotalMutez(purchase, terms), refusal };
}

/** The lines checkout sends: the ones the chain would accept as they stand. */
export const buyable = (checks: LineCheck[]) =>
  checks.filter((check): check is LineCheck & { purchase: PurchaseLine; totalMutez: number } => !check.refusal && check.purchase !== null && check.totalMutez !== null);

export const cartTotalMutez = (checks: LineCheck[]) => buyable(checks).reduce((sum, check) => sum + check.totalMutez, 0);

/**
 * What the network takes on top of the prices, measured on Shadownet with the v4 contracts (2026-12-16): a purchase's
 * fee was 0.0013 to 0.0015 tez (one copy, two with one made at purchase, one with its commercial rights; two in one
 * cart, 0.0026), and the first copy of an artwork in a wallet stores 67 bytes at 250 mutez a byte. The first purchase
 * of an artwork by a wallet also stores its count on the sale contract (the limit per wallet), an entry of about the
 * same size. Storage is priced the same on mainnet. An estimate, a little above the measures: the wallet shows the
 * exact figure.
 */
export const FEE_PER_PURCHASE_MUTEZ = 2_000;
export const STORAGE_PER_NEW_ARTWORK_MUTEZ = 67 * 250;
export const STORAGE_PER_NEW_COUNT_MUTEZ = 67 * 250;

/**
 * The estimate for these artworks, bought for the wallet itself: `owned` (copies it holds) and `bought` (copies it
 * has bought on the sale contract), by token id, leave out storage already paid; unknown counts as none.
 */
export function networkCostMutez(
  tokenIds: number[],
  owned: Record<string, number> | null,
  bought: Record<string, number> | null = null
): number {
  return tokenIds.reduce((sum, tokenId) => {
    const holds = (owned?.[String(tokenId)] ?? 0) > 0;
    const counted = (bought?.[String(tokenId)] ?? 0) > 0;
    return sum + FEE_PER_PURCHASE_MUTEZ + (holds ? 0 : STORAGE_PER_NEW_ARTWORK_MUTEZ) + (counted ? 0 : STORAGE_PER_NEW_COUNT_MUTEZ);
  }, 0);
}

/**
 * Buying a collector's listing on objkt (NFT3h): objkt's marketplace pays the seller, the royalty and the fees, then
 * moves the copy, so its fee is a little higher (0.00198 tez measured on Shadownet, 2026-12-16); nothing is counted
 * on the sale contract, and the copy stores 67 bytes only in a wallet that doesn't hold the artwork yet.
 */
export const RESALE_FEE_MUTEZ = 2_500;

export const resaleCostMutez = (holds: boolean) => RESALE_FEE_MUTEZ + (holds ? 0 : STORAGE_PER_NEW_ARTWORK_MUTEZ);

/** An estimate in tez, rounded up to a thousandth: "0.061". */
export const estimateText = (mutez: number) => (Math.ceil(mutez / 1000) / 1000).toFixed(3);

/**
 * Copies of an artwork that can still go into the cart: what one purchase may take now, less what's already in it
 * (a line with commercial rights is one copy, the most it can be).
 */
export function cartRoom(line: CartLine | undefined, maxQuantity: number): number {
  const held = !line ? 0 : line.commercial ? Math.max(1, maxQuantity) : line.quantity;
  return Math.max(0, maxQuantity - held);
}

/** The note beside Add to cart once the artwork is in the cart. */
export function inCartText(line: CartLine, single: boolean): string {
  if (line.commercial) return "In cart, with its commercial rights.";
  if (single) return "In cart.";
  return line.quantity === 1 ? "In cart: 1 copy." : `In cart: ${line.quantity} copies.`;
}
