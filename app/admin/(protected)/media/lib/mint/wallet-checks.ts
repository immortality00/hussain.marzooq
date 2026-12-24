import { shortWallet } from "@/lib/nft/tezos-contracts";
import type { AskConfirm } from "@/components/admin/choice-dialog/ConfirmDialog";
import { readContracts } from "@/lib/client/nft-admin-api";
import { mutezToTez } from "@/lib/nft/mint-fields";
import { walletForAction } from "@/hooks/useTezosWallet";

type Check = { ok: true; address: string } | { ok: false; error: string | null };
export type AdminContract = "collection" | "sale" | "offers";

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

type Question = Parameters<AskConfirm>[0];

/** Two questions, then Face ID or the password; false when any of the three is declined. */
async function twiceThenIdentity(ask: AskConfirm, confirmIdentity: () => Promise<boolean>, first: Question, second: Question) {
  if (!(await ask(first))) return false;
  return (await ask(second)) ? confirmIdentity() : false;
}

/** A price under the collection's Minimum price: asked twice, then Face ID or the password. */
export function confirmBelowMinimum(ask: AskConfirm, confirmIdentity: () => Promise<boolean>, priceMutez: number, minimumMutez: number) {
  const price = mutezToTez(priceMutez);
  return twiceThenIdentity(
    ask,
    confirmIdentity,
    {
      heading: `List it below your minimum price?`,
      detail: `Your minimum price is ${mutezToTez(minimumMutez)} tez. This lists it at ${price} tez.`,
      action: "Continue",
      variant: "warning",
    },
    { heading: `List it at ${price} tez?`, detail: "Anyone can collect it at this price once it's listed.", action: `List at ${price} tez` }
  );
}

/** Accepting offers of which some are under the collection's Minimum price (NFT3i): asked twice — what is under it, then
 * the acceptance itself (`second`) — then Face ID or the password. */
export function confirmOffersBelowMinimum(
  ask: AskConfirm,
  confirmIdentity: () => Promise<boolean>,
  low: { count: number; lowestMutez: number; minimumMutez: number },
  second: Question
) {
  const lowest = mutezToTez(low.lowestMutez);
  return twiceThenIdentity(
    ask,
    confirmIdentity,
    {
      heading: low.count === 1 ? "Accept an offer below your minimum price?" : `Accept ${low.count} offers below your minimum price?`,
      detail: `Your minimum price is ${mutezToTez(low.minimumMutez)} tez. ${low.count === 1 ? `This offer is ${lowest} tez.` : `The lowest of these is ${lowest} tez.`}`,
      action: "Continue",
      variant: "warning",
    },
    second
  );
}
