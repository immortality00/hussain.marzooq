import { isContractAddress } from "@/lib/nft/tezos-contracts";
import { lookalikeOf, type RecipientCheck } from "@/lib/nft/send-address";
import { readWallets } from "./watch/wallets";
import { tzktAccountUsed, tzktRecipientsOf } from "./tzkt";

// What the chain says about an address a wallet is about to send copies to: has it sent there before, does the
// address imitate one it has (address poisoning plants lookalikes in a wallet's history), is it a contract, has
// Tezos ever seen it. Public chain data only; nothing is kept.

const WALLETS_FOR_MS = 5 * 60_000;
let collectionWallets: { at: number; addresses: string[] } | null = null;

/** The collection's own wallets (admin, guardian, payout), read at most every five minutes per server instance. */
async function walletsOfCollection(): Promise<string[]> {
  if (collectionWallets && Date.now() - collectionWallets.at < WALLETS_FOR_MS) return collectionWallets.addresses;
  const { wallets } = await readWallets();
  collectionWallets = { at: Date.now(), addresses: wallets.map((wallet) => wallet.address) };
  return collectionWallets.addresses;
}

/** For testing: forget the collection's wallets. */
export function forgetCollectionWallets() {
  collectionWallets = null;
}

export async function checkRecipient(wallet: string, recipient: string): Promise<RecipientCheck> {
  const [sentTo, used, roles] = await Promise.all([tzktRecipientsOf(wallet), tzktAccountUsed(recipient), walletsOfCollection()]);
  const sentBefore = sentTo.has(recipient);
  const known = new Set([...sentTo, ...roles]);
  return {
    sentBefore,
    // An address the wallet already sends to, or one of the collection's own, is never a lookalike of another.
    lookalikeOf: sentBefore || roles.includes(recipient) ? null : lookalikeOf(recipient, known),
    contract: isContractAddress(recipient),
    used,
  };
}
