import { isWalletAddress } from "@/lib/nft/tezos-contracts";

// The collector's wallet address the NFT page keeps in this browser — public, it is on the chain — so it can
// show which artworks that wallet holds without loading any wallet code. Kept when a wallet connects through
// the site (Connect wallet, or a purchase); gone on Disconnect. Every read and write survives a browser that
// refuses storage.

const KEY = "hm.nft.wallet";
const EVENT = "hm-collector-wallet";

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

export const forgetCollector = () => write(null);

export function subscribeCollector(callback: () => void) {
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}
