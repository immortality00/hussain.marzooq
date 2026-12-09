"use client";

import { useId } from "react";
import { FOUND_VIA } from "@/lib/visit-source";

/** "How did you find me?" — optional; empty sends no answer. */
export default function ContactFoundVia({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const fieldId = useId();

  return (
    <div className="space-y-2 sm:col-span-2">
      <label htmlFor={fieldId} className="text-sm font-medium">
        How did you find me?
      </label>
      <select
        id={fieldId}
        name="found_via"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-xl border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
      >
        <option value="">Select…</option>
        {FOUND_VIA.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}
