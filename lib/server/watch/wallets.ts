import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { tzktStorage } from "@/lib/server/tzkt";

// Who controls the four contracts now, read from their storage: the alerts name each address, and the balance check
// covers each wallet.

export type Wallet = { address: string; label: string };
export type Wallets = {
  /** "the admin wallet", "the guardian and payout wallet", "the sale contract", by address. */
  names: Map<string, string>;
  /** Every wallet that signs or receives for the collection. */
  wallets: Wallet[];
};

function joinRoles(roles: string[]): string {
  return roles.length <= 1 ? (roles[0] ?? "") : `${roles.slice(0, -1).join(", ")} and ${roles[roles.length - 1]}`;
}

export async function readWallets(): Promise<Wallets> {
  const { collection, sale, payout, offers } = TEZOS_CONTRACTS;
  const [collectionStorage, saleStorage, payoutStorage, offersStorage] = await Promise.all([
    tzktStorage(collection),
    tzktStorage(sale),
    tzktStorage(payout),
    tzktStorage(offers),
  ]);
  if (!collectionStorage || !saleStorage || !payoutStorage || !offersStorage) throw new Error("TzKT doesn't know one of the contracts.");

  const roles = new Map<string, string[]>();
  const add = (address: unknown, role: string) => {
    if (typeof address !== "string" || !address) return;
    const list = roles.get(address) ?? [];
    if (!list.includes(role)) list.push(role);
    roles.set(address, list);
  };
  for (const storage of [collectionStorage, saleStorage, payoutStorage, offersStorage]) {
    add(storage.administrator, "admin wallet");
    add(storage.guardian, "guardian");
  }
  // The payout contract's `payout` is the wallet; the collection's `payout` is the payout contract itself.
  add(payoutStorage.payout, "payout wallet");

  const wallets = [...roles.entries()].map(([address, list]) => ({ address, label: `the ${joinRoles(list)}` }));
  const names = new Map(wallets.map((wallet) => [wallet.address, wallet.label]));
  names.set(collection, "the collection");
  names.set(sale, "the sale contract");
  names.set(payout, "the payout contract");
  names.set(offers, "the offers contract");
  return { names, wallets };
}
