"use client";

import { useId, useState } from "react";
import { Button } from "@/components/shared/Button";
import { BURN_WORD, burnTyped, burnWarnings } from "@/lib/nft/burn-warning";
import { QuantityStepper } from "../QuantityStepper";

const WIDE = "w-full justify-center disabled:opacity-60";
const FIELD =
  "w-full rounded-xl border bg-background px-3 py-2 text-base outline-none focus:ring-2 focus:ring-ring md:text-sm";

type Props = {
  owned: number;
  single: boolean;
  commercial: boolean;
  disabled: boolean;
  onBurn: (amount: number) => void;
  onCancel: () => void;
};

/**
 * Burning a collector's own copies, in the NFT window, behind the extra warning: what is lost, in red, then the word
 * typed before the wallet opens.
 */
export function BurnPanel({ owned, single, commercial, disabled, onBurn, onCancel }: Props) {
  const inputId = useId();
  const [amount, setAmount] = useState(1);
  const [typed, setTyped] = useState("");
  const count = Math.min(Math.max(1, amount), owned);
  const confirmed = burnTyped(typed);

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (confirmed) onBurn(count);
      }}
    >
      {owned > 1 ? (
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="text-muted-foreground">Copies to burn</span>
          <QuantityStepper value={count} max={owned} onChange={setAmount} />
        </div>
      ) : null}
      <div className="space-y-1 rounded-2xl bg-red-500/10 px-4 py-3 text-sm text-foreground ring-1 ring-red-500/30">
        {burnWarnings({ amount: count, single, commercial }).map((line, index) => (
          <p key={line} className={index === 0 ? "font-semibold" : undefined}>
            {line}
          </p>
        ))}
      </div>
      <label htmlFor={inputId} className="block text-sm font-medium">
        Type {BURN_WORD} to burn
      </label>
      <input
        id={inputId}
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
        autoComplete="off"
        autoCapitalize="characters"
        autoCorrect="off"
        spellCheck={false}
        maxLength={20}
        autoFocus
        className={FIELD}
      />
      <div className="grid grid-cols-2 gap-2">
        <Button type="submit" variant="solid" className={WIDE} disabled={!confirmed || disabled}>
          {single || count === 1 ? "Burn" : `Burn ${count}`}
        </Button>
        <Button className={WIDE} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
