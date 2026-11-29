"use client";

import { PasswordDialog } from "./PasswordDialog";

export function AddPasskeyDialog({
  busy,
  onAdd,
  onClose,
}: {
  busy: boolean;
  onAdd: (password: string) => Promise<boolean>;
  onClose: () => void;
}) {
  return <PasswordDialog title="Add a passkey" busy={busy} onSubmit={onAdd} onClose={onClose} />;
}
