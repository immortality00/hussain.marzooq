"use client";

import { useState, type FormEvent } from "react";
import { AdminButton } from "@/components/admin/AdminButton";
import { adminInputClasses } from "@/components/admin/admin-input";
import { ModalPortal } from "@/components/shared/ModalPortal";

/** Asks for the admin password again before a guarded action (adding a passkey, confirming it's you). */
export function PasswordDialog({
  title,
  busy,
  error,
  onSubmit,
  onClose,
}: {
  title: string;
  busy: boolean;
  error?: string | null;
  onSubmit: (password: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const [password, setPassword] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !password) return;
    if (await onSubmit(password)) onClose();
    else setPassword("");
  }

  return (
    <ModalPortal onClose={onClose} label={title} className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4">
      <form
        onSubmit={submit}
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-sm space-y-4 rounded-2xl border bg-background p-5 shadow-xl"
      >
        <p className="text-sm font-semibold">{title}</p>
        <input
          type="password"
          name="password"
          placeholder="Password"
          autoComplete="current-password"
          className={adminInputClasses()}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          aria-invalid={error ? true : undefined}
          required
        />
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <AdminButton type="button" onClick={onClose}>
            Cancel
          </AdminButton>
          <AdminButton type="submit" variant="solid" disabled={busy || !password}>
            Continue
          </AdminButton>
        </div>
      </form>
    </ModalPortal>
  );
}
