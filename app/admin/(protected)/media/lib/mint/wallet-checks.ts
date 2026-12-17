import { shortWallet } from "@/lib/nft/tezos-contracts";
import type { AskConfirm } from "@/components/admin/choice-dialog/ConfirmDialog";
import { readContracts } from "@/lib/client/nft-admin-api";
import { mutezToTez } from "@/lib/nft/mint-fields";
import { walletForAction } from "@/hooks/useTezosWallet";

type Check = { ok: true; address: string } | { ok: false; error: string | null };
export type AdminContract = "collection" | "sale";

/** The connected wallet, if it is the admin of every contract the action calls (connecting first if needed). */
export async function adminWallet(contract: AdminContract | AdminContract[]): Promise<Check> {
  const address = await walletForAction();
  if (!address) return { ok: false, error: null };
  const contracts = await readContracts();
  const other = [contract].flat().map((name) => contracts[name].administrator).find((admin) => admin !== address);
  return other === undefined
    ? { ok: true, address }
    : { ok: false, error: `Connect the collection's admin wallet (${shortWallet(other)}).` };
}

/**
 * A price under the collection's Minimum price: asked twice, then Face ID or the password.
 * Resolves false when any of the three is declined.
 */
export async function confirmBelowMinimum(
  ask: AskConfirm,
  confirmIdentity: () => Promise<boolean>,
  priceMutez: number,
  minimumMutez: number
) {
  const price = mutezToTez(priceMutez);
  const first = await ask({
    heading: `List it below your minimum price?`,
    detail: `Your minimum price is ${mutezToTez(minimumMutez)} tez. This lists it at ${price} tez.`,
    action: "Continue",
    variant: "warning",
  });
  if (!first) return false;
  const second = await ask({ heading: `List it at ${price} tez?`, detail: "Anyone can collect it at this price once it's listed.", action: `List at ${price} tez` });
  return second ? confirmIdentity() : false;
}
