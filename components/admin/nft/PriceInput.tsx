"use client";

import { useEffect, useId, useState } from "react";
import { adminInputClasses } from "@/components/admin/admin-input";
import { priceNote, type PriceLimits } from "@/lib/nft/price-limits";
import { cn } from "@/lib/utils";

// How long typing must pause before a problem shows. It goes as soon as the price changes: a half-typed
// "1" on the way to "10" never flashes, a fixed price is never told off.
const SETTLE_MS = 600;

type Props = {
  value: string;
  onChange: (value: string) => void;
  limits: PriceLimits;
  disabled?: boolean;
  /** The field's label, when the input sits inside its own <label>. */
  id?: string;
};

/** A price in tez with its limits said right under it: red when the contract would refuse it, amber when the site will ask first. */
export function PriceInput({ value, onChange, limits, disabled, id }: Props) {
  const own = useId();
  const inputId = id ?? own;
  const noteId = `${inputId}-note`;
  // Each keystroke is an edit; the note speaks only once the latest edit has rested (or the field is left).
  // Counting edits, not comparing values: typing back to a price that was wrong a moment ago must not flash.
  const [edit, setEdit] = useState(0);
  const [rested, setRested] = useState(0);

  useEffect(() => {
    if (rested === edit) return;
    const timer = window.setTimeout(() => setRested(edit), SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [edit, rested]);

  const note = !disabled && rested === edit ? priceNote(value, limits) : null;

  return (
    <>
      <input
        id={inputId}
        value={value}
        onChange={(event) => {
          setEdit((count) => count + 1);
          onChange(event.target.value);
        }}
        onBlur={() => setRested(edit)}
        disabled={disabled}
        inputMode="decimal"
        aria-invalid={note?.tone === "error" ? true : undefined}
        aria-describedby={note ? noteId : undefined}
        className={adminInputClasses()}
      />
      {note ? (
        <span id={noteId} role="status" className={cn("block text-xs", note.tone === "error" ? "text-destructive" : "text-amber-600 dark:text-amber-400")}>
          {note.text}
        </span>
      ) : null}
    </>
  );
}
