import { TEZOS_CONTRACTS, isContractAddress, isWalletAddress } from "./tezos-contracts";

// Where a copy may be sent, checked before the wallet opens: a copy sent to the wrong address is lost for good.
// The contract refuses only an address carrying an entrypoint, the collection and the payout contract; anything
// else it accepts, a typo, the sale and the offers contract included. Shared by the admin's card and the NFT window.

/** The address Tezos marketplaces send a token to when they "burn" it: nobody holds its key. */
export const BURN_ADDRESS = "tz1burnburnburnburnburnburnburjAYjjX";

const OWN_CONTRACTS = new Set([TEZOS_CONTRACTS.collection, TEZOS_CONTRACTS.sale, TEZOS_CONTRACTS.payout, TEZOS_CONTRACTS.offers]);

/** Why the site won't send to this address, from its text alone (the checksum and the chain are checked after). */
export function recipientRefusal(value: string, sender: string | null): string | null {
  const address = value.trim();
  if (!address) return "Enter the address to send it to.";
  if (address.includes("%")) return "That address points at an entrypoint: a copy sent there could never move again.";
  if (!isWalletAddress(address) && !isContractAddress(address)) return "That isn't a Tezos address (tz1, tz2, tz3, tz4 or KT1).";
  if (sender && address === sender) return "That's the wallet sending it.";
  if (address === BURN_ADDRESS) return "That's the burn address. Use Burn instead.";
  if (OWN_CONTRACTS.has(address)) return "That's one of the collection's own contracts: a copy sent there is lost for good.";
  return null;
}

const body = (address: string) => address.slice(3);

/**
 * Two different addresses that read alike at a glance (address poisoning: a lookalike planted in a wallet's
 * history to be copied by mistake). Ends are what people compare, and what wallets show: the first or last five
 * characters after the prefix, or the first and last three together. Two random addresses match this about once
 * in 300 million pairs.
 */
export function resembles(a: string, b: string): boolean {
  if (a === b) return false;
  const x = body(a);
  const y = body(b);
  return (
    x.slice(0, 5) === y.slice(0, 5) ||
    x.slice(-5) === y.slice(-5) ||
    (x.slice(0, 3) === y.slice(0, 3) && x.slice(-3) === y.slice(-3))
  );
}

/** The known address `address` imitates, if any. */
export function lookalikeOf(address: string, known: Iterable<string>): string | null {
  for (const candidate of known) if (resembles(address, candidate)) return candidate;
  return null;
}

/** The address in groups of five after its prefix, so it can be read and compared in full (tz1 YQYn8 X4XbL …). */
export function addressGroups(address: string): string[] {
  const groups = [address.slice(0, 3)];
  for (let start = 3; start < address.length; start += 5) groups.push(address.slice(start, start + 5));
  return groups;
}

/** What the chain says about a recipient, read by the site for the wallet sending to it. */
export type RecipientCheck = {
  /** This wallet has sent tez or tokens to it before. */
  sentBefore: boolean;
  /** A known address it imitates: the sender's past recipients, or the collection's own wallets. */
  lookalikeOf: string | null;
  /** A contract (KT1): it keeps a copy only if it can move it. */
  contract: boolean;
  /** Seen on Tezos at all: an address never used is often a typo of one that is. */
  used: boolean;
};

/** The refusal a check carries (a lookalike), worded for the person about to send. */
export function recipientCheckRefusal(check: RecipientCheck): string | null {
  return check.lookalikeOf
    ? `That address looks like ${check.lookalikeOf} but isn't it. Copy the address from its owner again, never from a wallet's history.`
    : null;
}

/** The warnings shown with the address before it is sent, in the order they matter. */
export function recipientWarnings(check: RecipientCheck): string[] {
  const warnings: string[] = [];
  if (check.contract) warnings.push("This is a contract, not a wallet. A contract that can't move the copy keeps it for good.");
  if (!check.used) warnings.push("This address has never been used on Tezos. Check it's the right one.");
  else if (!check.sentBefore) warnings.push("This wallet has never sent anything to this address before.");
  return warnings;
}
