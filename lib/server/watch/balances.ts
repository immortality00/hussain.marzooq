import { mutezToTez } from "@/lib/nft/mint-fields";
import { shortWallet, TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { isLowBalance, ROYALTIES_ALERT_MUTEZ, wrappedText } from "@/lib/nft/wallet-balance";
import { tzktBalances, tzktTokenBalance } from "@/lib/server/tzkt";
import { capitalize } from "@/lib/watch-message";
import type { Finding, SourceResult } from "@/lib/watch-findings";
import { readWallets } from "./wallets";

// Every 10 minutes: the admin wallet, the guardian and the payout wallet each need tez for network fees — the guardian
// most of all, since pausing every sale in an emergency is a transaction it pays for (lib/nft/wallet-balance.ts). And
// royalties paid in objkt's wrapped tez wait in the payout contract until he sends them on: nothing else would say so.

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
      title: `Low balance — ${wallet.label}`,
      text: `${capitalize(wallet.label)} (${shortWallet(wallet.address)}) holds under 1 tez.`,
      detail: `It holds ${mutezToTez(mutez)} tez, and every transaction it signs costs a network fee.`,
      solved: `${capitalize(wallet.label)} (${shortWallet(wallet.address)}) holds 1 tez or more again.`,
    });
  }
  if (waiting >= ROYALTIES_ALERT_MUTEZ) {
    findings.push({
      key: `royalties:${payout}`,
      title: "Royalties waiting",
      text: `The payout contract holds ${wrappedText(waiting)} in royalties, to be sent on to the payout wallet.`,
      detail: "oXTZ is objkt's wrapped tez, worth exactly its tez: its auctions and many of its offers pay in it.",
      // "Royalties sent on" tells it, from the payout contract's own event.
      solved: null,
    });
  }
  return { ok: true, findings };
}
