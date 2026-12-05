"use client";

import { useState } from "react";
import { confirmIdentity, identityAnswer } from "@/lib/client/admin-security-api";
import { PasswordDialog } from "./PasswordDialog";

type Pending = { resolve: (password: string | null) => void };

/**
 * "Confirm it's you": Face ID / Touch ID, else the password in a dialog. `answer()` gets the answer a guarded change
 * carries for the server to check (null when cancelled); `check()` has the server check it on its own, for an action it
 * can't check itself — true once accepted, false when cancelled; it throws the server's reason.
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

  return { check: () => confirmIdentity(askPassword), answer: () => identityAnswer(askPassword), dialog };
}
