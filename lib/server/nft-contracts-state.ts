import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { tzktBalances, tzktBigMapEntries, tzktStorage, tzktTokenBalance } from "./tzkt";

// The four contracts as the Collections page shows them: who controls each one and the votes in flight.

export type Vote = { candidate: string | null; at: string; epoch: number };
export type Votes = { byAdmin: Vote | null; byGuardian: Vote | null };
export type Approval = { candidate: string; until: string; epoch: number };

export type ControlState = {
  address: string;
  administrator: string;
  guardian: string;
  epoch: number;
  adminVotes: Votes;
  adminApproved: Approval | null;
  guardianVotes: Votes;
  guardianApproved: Approval | null;
};

export type ContractsState = {
  collection: ControlState & { minters: string[]; minterVotes: { minter: string; votes: Votes }[]; nextTokenId: number };
  sale: ControlState & { paused: boolean };
  /** The offers contract (NFT3i): paused with the sale by Pause all sales. */
  offers: ControlState & { paused: boolean };
  /** `wrappedMutez`: the royalties it was paid in objkt's wrapped tez (oXTZ) and still holds. */
  payout: ControlState & { wallet: string; payoutVotes: Votes; payoutApproved: Approval | null; wrappedMutez: number };
  readAt: string;
};

const text = (value: unknown) => (typeof value === "string" ? value : "");
const number = (value: unknown) => (typeof value === "string" && /^\d+$/.test(value) ? Number(value) : 0);
const object = (value: unknown) =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

function vote(value: unknown): Vote | null {
  const source = object(value);
  if (!source) return null;
  return { candidate: typeof source.candidate === "string" ? source.candidate : null, at: text(source.at), epoch: number(source.epoch) };
}

function votes(value: unknown): Votes {
  const source = object(value);
  return { byAdmin: vote(source?.by_admin), byGuardian: vote(source?.by_guardian) };
}

function approval(value: unknown): Approval | null {
  const source = object(value);
  if (!source || typeof source.candidate !== "string") return null;
  return { candidate: source.candidate, until: text(source.until), epoch: number(source.epoch) };
}

function control(address: string, storage: Record<string, unknown>): ControlState {
  return {
    address,
    administrator: text(storage.administrator),
    guardian: text(storage.guardian),
    epoch: number(storage.epoch),
    adminVotes: votes(storage.admin_votes),
    adminApproved: approval(storage.admin_approved),
    guardianVotes: votes(storage.guardian_votes),
    guardianApproved: approval(storage.guardian_approved),
  };
}

export async function readContractsState(): Promise<ContractsState> {
  const { collection, sale, payout, offers, wrappedTez } = TEZOS_CONTRACTS;
  const [collectionStorage, saleStorage, payoutStorage, offersStorage, minters, minterVotes, wrappedMutez] = await Promise.all([
    tzktStorage(collection),
    tzktStorage(sale),
    tzktStorage(payout),
    tzktStorage(offers),
    tzktBigMapEntries(collection, "minters"),
    tzktBigMapEntries(collection, "minter_votes"),
    tzktTokenBalance(payout, wrappedTez),
  ]);
  if (!collectionStorage || !saleStorage || !payoutStorage || !offersStorage) throw new Error("TzKT doesn't know one of the contracts.");

  return {
    collection: {
      ...control(collection, collectionStorage),
      minters: minters.map((entry) => text(entry.key)).filter(Boolean),
      minterVotes: minterVotes.map((entry) => ({ minter: text(entry.key), votes: votes(entry.value) })),
      nextTokenId: number(collectionStorage.next_token_id),
    },
    sale: { ...control(sale, saleStorage), paused: saleStorage.paused === true },
    offers: { ...control(offers, offersStorage), paused: offersStorage.paused === true },
    payout: {
      ...control(payout, payoutStorage),
      wallet: text(payoutStorage.payout),
      payoutVotes: votes(payoutStorage.payout_votes),
      payoutApproved: approval(payoutStorage.payout_approved),
      wrappedMutez,
    },
    readAt: new Date().toISOString(),
  };
}

/** The wallets of the collection — every admin wallet and guardian, and the payout wallet — in the order shown. */
export function collectionWallets(contracts: ContractsState): string[] {
  const { collection, sale, payout, offers } = contracts;
  const addresses = [
    collection.administrator,
    sale.administrator,
    payout.administrator,
    offers.administrator,
    collection.guardian,
    sale.guardian,
    payout.guardian,
    offers.guardian,
    payout.wallet,
  ];
  return [...new Set(addresses.filter(Boolean))];
}

/** The tez each wallet of the collection holds, in mutez; a wallet the chain never saw holds 0. */
export async function readWalletBalances(contracts: ContractsState): Promise<Record<string, number>> {
  const addresses = collectionWallets(contracts);
  const found = await tzktBalances(addresses);
  return Object.fromEntries(addresses.map((address) => [address, found.get(address) ?? 0]));
}
