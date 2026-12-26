import { mutezToTez } from "@/lib/nft/mint-fields";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { isLowBalance, ROYALTIES_ALERT_MUTEZ, wrappedText } from "@/lib/nft/wallet-balance";
import { tzktBalances, tzktTokenBalance } from "@/lib/server/tzkt";
import { capitalize } from "@/lib/watch-message";
import type { Finding, SourceResult } from "@/lib/watch-findings";
import { readWallets, type WalletRole } from "./wallets";

// Every 10 minutes: the admin wallet, the guardian and the payout wallet each need tez for network fees — the guardian
// most of all, since pausing every sale in an emergency is a transaction it pays for (lib/nft/wallet-balance.ts). And
// royalties paid in objkt's wrapped tez wait in the payout contract until he signs something: nothing else would say so.

// Why each wallet needs some, the most pressing first: one wallet can be two of them.
const NEEDS: [WalletRole, string][] = [
  ["guardian", "Without a few XTZ it can't pay the small fee to pause your sales in an emergency."],
  ["admin", "Everything it signs has a small fee: a mint, a listing, an answer to an offer."],
  ["payout", "Moving your money out of it has a small fee."],
];

export async function checkBalances(): Promise<SourceResult> {
  const { payout, wrappedTez } = TEZOS_CONTRACTS;
  const [{ wallets }, waiting] = await Promise.all([readWallets(), tzktTokenBalance(payout, wrappedTez)]);
  const balances = await tzktBalances(wallets.map((wallet) => wallet.address));
  const findings: Finding[] = [];
  for (const wallet of wallets) {
    const mutez = balances.get(wallet.address) ?? 0;
    if (!isLowBalance(mutez)) continue;
    findings.push({
      key: `balance:${wallet.address}`,
      title: `${capitalize(wallet.label)} is running low`,
      text: `It holds ${mutezToTez(mutez)} XTZ. ${NEEDS.find(([role]) => wallet.roles.includes(role))![1]} Send it a few XTZ.`,
      detail: `Its address: ${wallet.address}`,
      solved: { title: `${capitalize(wallet.label)} has enough again`, text: "It holds 1 XTZ or more." },
    });
  }
  if (waiting >= ROYALTIES_ALERT_MUTEZ) {
    findings.push({
      key: `royalties:${payout}`,
      title: `${wrappedText(waiting)} in royalties is waiting`,
      text: "It came from a sale on objkt, paid in oXTZ (1 oXTZ is worth 1 XTZ). It goes to your payout wallet with the next thing you sign for an artwork, or now if you press Send in Collections → Contracts → Payout.",
      // Its arrival is told from the payout contract's own event ("0.5 oXTZ in royalties arrived").
      solved: null,
    });
  }
  return { ok: true, findings };
}
