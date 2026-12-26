import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { ROYALTIES_ALERT_MUTEZ } from "@/lib/nft/wallet-balance";
import { tzktStorage, tzktTokenBalance } from "./tzkt";

/** Royalties a marketplace paid in objkt's wrapped tez, still in the payout contract, and the wallets that may send
 * them on to the payout wallet. A speck anyone could have sent counts as nothing. */
export type RoyaltiesWaiting = { waitingMutez: number; signers: string[] };

export async function royaltiesWaiting(): Promise<RoyaltiesWaiting> {
  const waitingMutez = await tzktTokenBalance(TEZOS_CONTRACTS.payout, TEZOS_CONTRACTS.wrappedTez);
  if (waitingMutez < ROYALTIES_ALERT_MUTEZ) return { waitingMutez: 0, signers: [] };
  const storage = (await tzktStorage(TEZOS_CONTRACTS.payout)) ?? {};
  return { waitingMutez, signers: [storage.administrator, storage.guardian].filter((address): address is string => typeof address === "string") };
}
