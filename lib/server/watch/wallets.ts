import { joined } from "@/lib/nft/alert-words/context";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { tzktStorage } from "@/lib/server/tzkt";

// Who controls the four contracts now, read from their storage: the alerts name each address, and the balance check
// covers each wallet.

export type WalletRole = "admin" | "guardian" | "payout";
export type Wallet = { address: string; label: string; roles: WalletRole[] };
export type Wallets = {
  /** "your admin wallet", "your guardian and payout wallet", "your sale contract", by address. */
  names: Map<string, string>;
  /** Every wallet that signs or receives for the collection. */
  wallets: Wallet[];
  /** The sale and the offers contract, when paused. */
  paused: Set<string>;
};

export async function readWallets(): Promise<Wallets> {
  const { collection, sale, payout, offers } = TEZOS_CONTRACTS;
  const [collectionStorage, saleStorage, payoutStorage, offersStorage] = await Promise.all([
    tzktStorage(collection),
    tzktStorage(sale),
    tzktStorage(payout),
    tzktStorage(offers),
  ]);
  if (!collectionStorage || !saleStorage || !payoutStorage || !offersStorage) throw new Error("TzKT doesn't know one of the contracts.");

  const roles = new Map<string, WalletRole[]>();
  const add = (address: unknown, role: WalletRole) => {
    if (typeof address !== "string" || !address) return;
    const list = roles.get(address) ?? [];
    if (!list.includes(role)) list.push(role);
    roles.set(address, list);
  };
  for (const storage of [collectionStorage, saleStorage, payoutStorage, offersStorage]) {
    add(storage.administrator, "admin");
    add(storage.guardian, "guardian");
  }
  // The payout contract's `payout` is the wallet; the collection's `payout` is the payout contract itself.
  add(payoutStorage.payout, "payout");

  const wallets = [...roles.entries()].map(([address, list]) => ({ address, label: `your ${joined(list)} wallet`, roles: list }));
  const names = new Map(wallets.map((wallet) => [wallet.address, wallet.label]));
  names.set(collection, "your collection");
  names.set(sale, "your sale contract");
  names.set(payout, "your payout contract");
  names.set(offers, "your offers contract");
  const paused = new Set([...(saleStorage.paused === true ? [sale] : []), ...(offersStorage.paused === true ? [offers] : [])]);
  return { names, wallets, paused };
}
