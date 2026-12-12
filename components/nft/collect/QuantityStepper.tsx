"use client";

import { Minus, Plus } from "lucide-react";

const STEP =
  "hm-press hm-press-quick grid size-9 place-items-center rounded-full text-foreground hover:bg-foreground/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:opacity-40";

/** How many copies, from 1 up to `max` (what the wallet may still collect, and the copies left). */
export function QuantityStepper({
  value,
  max,
  disabled = false,
  onChange,
}: {
  value: number;
  max: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <div role="group" aria-label="Copies" className="inline-flex items-center gap-1 rounded-full border border-foreground/20 p-0.5">
      <button type="button" aria-label="One copy fewer" className={STEP} disabled={disabled || value <= 1} onClick={() => onChange(value - 1)}>
        <Minus className="size-4" aria-hidden="true" />
      </button>
      <span aria-live="polite" className="min-w-7 text-center text-sm font-semibold tabular-nums">
        {value}
      </span>
      <button type="button" aria-label="One copy more" className={STEP} disabled={disabled || value >= max} onClick={() => onChange(value + 1)}>
        <Plus className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}
