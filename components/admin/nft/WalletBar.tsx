"use client";

import { Wallet } from "lucide-react";
import { AdminButton } from "@/components/admin/AdminButton";
import { useTezosWallet } from "@/hooks/useTezosWallet";
import { shortWallet } from "@/lib/nft/tezos-contracts";

/** The connected wallet and its role in the collection; `roleOf` names it (Admin wallet, Guardian). */
export function WalletBar({ roleOf }: { roleOf?: (address: string) => string | null }) {
  const wallet = useTezosWallet();
  const role = wallet.address && roleOf ? roleOf(wallet.address) : null;

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border px-4 py-3 text-sm">
      <Wallet className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      {wallet.address ? (
        <>
          <span className="min-w-0 flex-1 wrap-anywhere">
            <span className="font-mono text-xs">{shortWallet(wallet.address)}</span>
            {role ? <span className="text-muted-foreground"> · {role}</span> : null}
          </span>
          <AdminButton size="sm" onClick={() => void wallet.disconnect()} disabled={wallet.busy}>
            Disconnect
          </AdminButton>
        </>
      ) : (
        <>
          <span className="min-w-0 flex-1 text-muted-foreground">No wallet connected.</span>
          <AdminButton size="sm" variant="solid" onClick={() => void wallet.connect()} disabled={wallet.busy}>
            {wallet.busy ? "Connecting…" : "Connect wallet"}
          </AdminButton>
        </>
      )}
      {wallet.error ? <p className="w-full text-xs text-destructive">{wallet.error}</p> : null}
    </div>
  );
}
