"use client";

import { Button } from "@/components/shared/Button";
import { shortWallet } from "@/lib/nft/tezos-contracts";

const WIDE = "w-full justify-center disabled:opacity-60";

/** A wallet remembered from an earlier visit, shown before anything is sent with it: go on with it, or pick another. */
export function ChooseWallet({ address, action, onContinue }: { address: string; action: string; onContinue: (another: boolean) => void }) {
  return (
    <div className="grid gap-2">
      <Button variant="solid" className={WIDE} onClick={() => onContinue(false)}>
        {action} with {shortWallet(address)}
      </Button>
      <Button className={WIDE} onClick={() => onContinue(true)}>
        Use another wallet
      </Button>
    </div>
  );
}

/** The wallet a purchase will use, under its buttons, and the way to pick another before buying. */
export function WalletRow({ address, disabled, onSwitch }: { address: string; disabled: boolean; onSwitch: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
      <span>
        Wallet <span className="font-mono">{shortWallet(address)}</span>
      </span>
      <button
        type="button"
        className="hm-press hm-press-quick underline underline-offset-4 hover:text-foreground disabled:opacity-60"
        disabled={disabled}
        onClick={onSwitch}
      >
        Use another wallet
      </button>
    </div>
  );
}
