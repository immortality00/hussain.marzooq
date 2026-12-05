import { mutezToTez } from "@/lib/nft/mint-fields";
import { shortWallet } from "@/lib/nft/tezos-contracts";
import { isLowBalance } from "@/lib/nft/wallet-balance";
import { tzktBalances } from "@/lib/server/tzkt";
import { capitalize } from "@/lib/watch-message";
import type { Finding, SourceResult } from "@/lib/watch-findings";
import { readWallets } from "./wallets";

// Every 10 minutes: the admin wallet, the guardian and the payout wallet each need tez for network fees — the guardian
// most of all, since pausing every sale in an emergency is a transaction it pays for (lib/nft/wallet-balance.ts).

export async function checkBalances(): Promise<SourceResult> {
  const { wallets } = await readWallets();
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
    });
  }
  return { ok: true, findings };
}
