"use client";

import { Wallet, X } from "lucide-react";
import { chipClasses } from "@/components/shared/chip-classes";
import { shortWallet } from "@/lib/nft/tezos-contracts";
import { useCollect } from "./CollectProvider";

/**
 * Connect wallet, at the end of the NFT page's search bar: a collector connects once and every artwork their
 * wallet holds shows "You own …". Connected, it shows the address and Disconnect. Wallet code loads only when
 * it's pressed.
 */
export function CollectorButton() {
  const collect = useCollect();
  if (!collect) return null;
  const { collector } = collect;

  if (collector.address) {
    return (
      <span className={chipClasses(false, "shrink-0 gap-2 pr-1.5")}>
        <Wallet aria-hidden className="h-4 w-4" />
        <span className="font-mono">{shortWallet(collector.address)}</span>
        <button
          type="button"
          aria-label="Disconnect wallet"
          onClick={() => void collector.disconnect()}
          className="hm-press hm-press-quick grid size-6 place-items-center rounded-full hover:bg-foreground/10"
        >
          <X aria-hidden className="h-3.5 w-3.5" />
        </button>
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={() => void collector.connect()}
      disabled={collector.connecting}
      className={chipClasses(false, "shrink-0 gap-2 disabled:opacity-60")}
    >
      {collector.connecting ? <span aria-hidden className="hm-spinner [--hm-spinner-size:1rem]" /> : <Wallet aria-hidden className="h-4 w-4" />}
      {collector.connecting ? "Connecting…" : "Connect wallet"}
    </button>
  );
}

/** Why the last connect failed, under the search bar (nothing after a cancel). */
export function CollectorError() {
  const error = useCollect()?.collector.error;
  return error ? (
    <p role="status" className="mt-2 text-xs text-muted-foreground">
      {error}
    </p>
  ) : null;
}
