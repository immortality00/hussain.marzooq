"use client";

import { useId, useState } from "react";
import { AddressGroups, AddressWarnings } from "@/components/nft/AddressGroups";
import { Button } from "@/components/shared/Button";
import { FormStatus } from "@/components/shared/FormStatus";
import { verifyRecipient } from "@/lib/client/recipient-check";
import { countOf } from "@/lib/plural";
import { QuantityStepper } from "../QuantityStepper";

const WIDE = "w-full justify-center disabled:opacity-60";
const FIELD =
  "w-full rounded-xl border bg-background px-3 py-2 font-mono text-base outline-none focus:ring-2 focus:ring-ring md:text-sm";

type Ready = { address: string; warnings: string[] };

type Props = {
  /** The wallet holding the copies, which signs. */
  holder: string;
  owned: number;
  /** The copy carries the commercial rights mark: they go with it. */
  commercial: boolean;
  disabled: boolean;
  onSend: (to: string, amount: number) => void;
  onCancel: () => void;
};

/**
 * Sending a collector's own copies, in the NFT window: the address and how many, then every check before the wallet
 * opens (verifyRecipient), then the address shown back in full with what the chain says about it, and Send.
 */
export function SendPanel({ holder, owned, commercial, disabled, onSend, onCancel }: Props) {
  const inputId = useId();
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState(1);
  const [checking, setChecking] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [ready, setReady] = useState<Ready | null>(null);
  const count = Math.min(Math.max(1, amount), owned);

  async function check() {
    setChecking(true);
    setRefusal(null);
    try {
      const verdict = await verifyRecipient(holder, to);
      if (verdict.ok) setReady({ address: verdict.address, warnings: verdict.warnings });
      else setRefusal(verdict.text);
    } catch (error) {
      setRefusal(error instanceof Error ? error.message : "The address couldn't be checked. Try again.");
    } finally {
      setChecking(false);
    }
  }

  if (ready) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">Send {countOf(count, "copy", "copies")} to</p>
        <AddressGroups address={ready.address} />
        <AddressWarnings warnings={commercial ? [...ready.warnings, "The commercial rights go with it."] : ready.warnings} />
        <div className="grid grid-cols-2 gap-2">
          <Button variant="solid" className={WIDE} disabled={disabled} onClick={() => onSend(ready.address, count)}>
            Send
          </Button>
          <Button className={WIDE} onClick={() => setReady(null)}>
            Back
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        void check();
      }}
    >
      <label htmlFor={inputId} className="block text-sm font-medium">
        Send to
      </label>
      <input
        id={inputId}
        value={to}
        onChange={(event) => setTo(event.target.value)}
        placeholder="tz1…"
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        maxLength={120}
        autoFocus
        aria-invalid={refusal ? true : undefined}
        className={FIELD}
      />
      {owned > 1 ? (
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="text-muted-foreground">Copies</span>
          <QuantityStepper value={count} max={owned} onChange={setAmount} />
        </div>
      ) : null}
      <FormStatus status={refusal ? { type: "err", text: refusal } : null} />
      <div className="grid grid-cols-2 gap-2">
        <Button type="submit" variant="solid" className={WIDE} disabled={checking || disabled || !to.trim()}>
          {checking ? "Checking…" : "Check address"}
        </Button>
        <Button className={WIDE} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
