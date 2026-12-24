import { isWalletAddress, TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";

// The collector's wallet address the NFT page keeps in this browser — public, it is on the chain — so it can
// show which artworks that wallet holds without loading any wallet code. Kept when a wallet connects through
// the site (Connect wallet, or a purchase); gone on Disconnect. Every read and write survives a browser that
// refuses storage.

const KEY = "hm.nft.wallet";
const EVENT = "hm-collector-wallet";
const HOLDINGS_KEY = `hm.nft.holdings.${TEZOS_CONTRACTS.collection}`;

export function readCollector(): string | null {
  try {
    const value = window.localStorage.getItem(KEY);
    return value && isWalletAddress(value) ? value : null;
  } catch {
    return null;
  }
}

function write(value: string | null) {
  try {
    if (value) window.localStorage.setItem(KEY, value);
    else window.localStorage.removeItem(KEY);
  } catch {
    // Storage refused: the label shows for this visit only.
  }
  window.dispatchEvent(new Event(EVENT));
}

export const rememberCollector = (address: string) => {
  if (isWalletAddress(address) && readCollector() !== address) write(address);
};

export const forgetCollector = () => {
  try {
    window.localStorage.removeItem(HOLDINGS_KEY);
  } catch {
    // Storage refused: nothing was kept.
  }
  write(null);
};

/** What the wallet held and had bought when it was last read, by token id: shown at once on a return visit, then read
 * again from the chain. Kept beside the address, in this browser only. */
export type KeptHoldings = { address: string; owned: Record<string, number>; bought: Record<string, number> };

const countsOf = (value: unknown): Record<string, number> =>
  value && typeof value === "object"
    ? Object.fromEntries(Object.entries(value).filter((entry): entry is [string, number] => /^\d{1,18}$/.test(entry[0]) && Number.isSafeInteger(entry[1]) && entry[1] > 0))
    : {};

export function readKeptHoldings(address: string): KeptHoldings | null {
  try {
    const kept = JSON.parse(window.localStorage.getItem(HOLDINGS_KEY) ?? "null") as Partial<KeptHoldings> | null;
    return kept?.address === address ? { address, owned: countsOf(kept.owned), bought: countsOf(kept.bought) } : null;
  } catch {
    return null;
  }
}

export function keepHoldings(holdings: KeptHoldings) {
  try {
    window.localStorage.setItem(HOLDINGS_KEY, JSON.stringify(holdings));
  } catch {
    // Storage refused: read again next time.
  }
}

export function subscribeCollector(callback: () => void) {
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}
