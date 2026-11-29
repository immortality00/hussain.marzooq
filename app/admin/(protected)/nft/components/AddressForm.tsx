"use client";

import { useId, useState } from "react";
import { AdminButton } from "@/components/admin/AdminButton";
import { adminInputClasses } from "@/components/admin/admin-input";

type Props = {
  label: string;
  placeholder: string;
  submitLabel: string;
  busy: boolean;
  /** Why this address can't be used, or null (the contracts' own rules first, then the address's checksum). */
  check: (address: string) => string | null | Promise<string | null>;
  onSubmit: (address: string) => Promise<boolean>;
  onCancel: () => void;
};

/** The address a vote is for, checked against the contract's rules before anything is sent. */
export function AddressForm({ label, placeholder, submitLabel, busy, check, onSubmit, onCancel }: Props) {
  const id = useId();
  const [address, setAddress] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    const target = address.trim();
    const problem = await check(target);
    setError(problem);
    if (problem) return;
    if (await onSubmit(target)) setAddress("");
  }

  return (
    <form
      className="space-y-2 rounded-2xl border p-3"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </label>
      <input
        id={id}
        value={address}
        onChange={(event) => {
          setAddress(event.target.value);
          setError(null);
        }}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={adminInputClasses("md", "font-mono")}
      />
      {error ? (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <AdminButton type="submit" size="sm" variant="solid" disabled={busy}>
          {submitLabel}
        </AdminButton>
        <AdminButton size="sm" variant="ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </AdminButton>
      </div>
    </form>
  );
}
