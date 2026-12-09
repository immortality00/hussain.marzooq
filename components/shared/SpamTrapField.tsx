"use client";

import { useId } from "react";
import { SPAM_TRAP_FIELD } from "@/lib/spam-trap";

/** The public forms' hidden trap: out of sight, out of the tab order and hidden from screen readers. Read it from the
 *  form's data, or pass `value` and `onChange` where the form keeps no `<form>` element. */
export function SpamTrapField({ value, onChange }: { value?: string; onChange?: (value: string) => void }) {
  const id = useId();
  return (
    <div className="sr-only" aria-hidden="true">
      <label htmlFor={id}>Leave this empty</label>
      <input
        id={id}
        name={SPAM_TRAP_FIELD}
        type="text"
        tabIndex={-1}
        autoComplete="off"
        {...(onChange ? { value: value ?? "", onChange: (event) => onChange(event.target.value) } : {})}
      />
    </div>
  );
}
