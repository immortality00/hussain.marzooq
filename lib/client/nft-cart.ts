import { parseCart, type CartLine } from "@/lib/nft/cart";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";

// The cart, kept in this browser only: which artworks, how many copies, with or without their commercial rights —
// never a price. Named after the collection's contract, so a new collection (mainnet) starts with an empty cart.
// Every read and write survives a browser that refuses storage (the cart then lasts this visit only).

const KEY = `hm.nft.cart.${TEZOS_CONTRACTS.collection}`;
const EVENT = "hm-nft-cart";

/** For a browser that refuses storage: the cart held in memory for this visit. */
let memory: string | null = null;

/** The stored cart as text (useSyncExternalStore compares it by value); null when empty. */
export function readCartText(): string | null {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return memory;
  }
}

export function cartLinesOf(text: string | null): CartLine[] {
  if (!text) return [];
  try {
    return parseCart(JSON.parse(text));
  } catch {
    return [];
  }
}

export function writeCart(lines: CartLine[]) {
  const text = lines.length ? JSON.stringify(parseCart(lines)) : null;
  memory = text;
  try {
    if (text) window.localStorage.setItem(KEY, text);
    else window.localStorage.removeItem(KEY);
  } catch {
    // Storage refused: the cart lasts this visit only.
  }
  window.dispatchEvent(new Event(EVENT));
}

export function subscribeCart(callback: () => void) {
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}
