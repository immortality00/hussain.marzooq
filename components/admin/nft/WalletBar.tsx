"use client";

import { Wallet } from "lucide-react";
import { AdminButton } from "@/components/admin/AdminButton";
import { useTezosWallet } from "@/hooks/useTezosWallet";
import { shortWallet } from "@/lib/nft/tezos-contracts";
import { cn } from "@/lib/utils";

/** The connected wallet and its role in the collection; `roleOf` names it (Admin wallet, Guardian). `inline` drops its
 * frame and lets it sit in a toolbar (the Collections page's, beside the chain tabs). */
export function WalletBar({ roleOf, inline = false }: { roleOf?: (address: string) => string | null; inline?: boolean }) {
  const wallet = useTezosWallet();
  const role = wallet.address && roleOf ? roleOf(wallet.address) : null;
  const text = cn("min-w-0", inline ? null : "flex-1");

  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 text-sm", inline ? null : "rounded-2xl border px-4 py-3")}>
      <Wallet className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      {wallet.address ? (
        <>
          <span className={cn(text, "wrap-anywhere")}>
            <span className="font-mono text-xs">{shortWallet(wallet.address)}</span>
            {role ? <span className="text-muted-foreground"> · {role}</span> : null}
          </span>
          <AdminButton size="sm" onClick={() => void wallet.disconnect()} disabled={wallet.busy}>
            Disconnect
          </AdminButton>
        </>
      ) : (
        <>
          <span className={cn(text, "text-muted-foreground")}>No wallet connected.</span>
          <AdminButton size="sm" variant="solid" onClick={() => void wallet.connect()} disabled={wallet.busy}>
            {wallet.disconnecting ? "Disconnecting…" : wallet.busy ? "Connecting…" : "Connect wallet"}
          </AdminButton>
        </>
      )}
      {wallet.error ? <p className="w-full text-xs text-destructive">{wallet.error}</p> : null}
    </div>
  );
}
