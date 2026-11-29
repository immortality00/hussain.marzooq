"use client";

import { useState } from "react";
import { confirmIdentity } from "@/lib/client/admin-security-api";
import { PasswordDialog } from "./PasswordDialog";

type Pending = { resolve: (password: string | null) => void };

/**
 * "Confirm it's you" before a guarded action: Face ID / Touch ID, else the password in a dialog.
 * `check()` resolves true once the server accepted it, false when cancelled, and throws its reason.
 */
export function useConfirmIdentity() {
  const [pending, setPending] = useState<Pending | null>(null);

  const askPassword = () => new Promise<string | null>((resolve) => setPending({ resolve }));

  const dialog = pending ? (
    <PasswordDialog
      title="Confirm it's you"
      busy={false}
      onSubmit={async (password) => {
        pending.resolve(password);
        setPending(null);
        return false;
      }}
      onClose={() => {
        pending.resolve(null);
        setPending(null);
      }}
    />
  ) : null;

  return { check: () => confirmIdentity(askPassword), dialog };
}
