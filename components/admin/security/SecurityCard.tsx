"use client";

import { useState } from "react";
import { KeyRound, LogOut, ShieldAlert } from "lucide-react";
import { AdminButton } from "@/components/admin/AdminButton";
import { AdminCard } from "@/components/admin/AdminCard";
import { AdminLink } from "@/components/admin/AdminLink";
import { AdminActionFeedback } from "@/components/admin/action-feedback/AdminActionFeedback";
import { ConfirmDialog, useConfirmDialog } from "@/components/admin/choice-dialog/ConfirmDialog";
import { useAdminData } from "@/hooks/useAdminData";
import { ADMIN_APPROVE_SIGN_IN_PATH } from "@/lib/auth/admin-next-path";
import type { AdminPasskey } from "@/lib/server/passkeys";
import { AddPasskeyDialog } from "./AddPasskeyDialog";
import { PasskeyList } from "./PasskeyList";
import { useAdminSecurity } from "./useAdminSecurity";

export function SecurityCard() {
  const security = useAdminData()?.security;
  const actions = useAdminSecurity();
  const [adding, setAdding] = useState(false);
  const confirmation = useConfirmDialog();

  if (!security) return null;

  async function remove(passkey: AdminPasskey) {
    if (!(await confirmation.ask({ heading: `Remove the passkey “${passkey.name}”?`, action: "Remove" }))) return;
    await actions.remove(passkey.id);
  }

  async function signOutOthers() {
    if (!(await confirmation.ask({ heading: "Sign out every other device?", action: "Sign out everywhere" }))) return;
    await actions.signOutOthers();
  }

  return (
    <AdminCard title="Security" focusId="security">
      <div className="space-y-3 px-5 py-3 text-sm">
        {security.signIns.length > 0 ? (
          <AdminLink
            href={ADMIN_APPROVE_SIGN_IN_PATH}
            className="flex items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-amber-700 dark:text-amber-300"
          >
            <ShieldAlert className="size-4 shrink-0" />
            <span className="min-w-0 flex-1 wrap-anywhere">Sign-in waiting — {security.signIns[0]!.device}</span>
          </AdminLink>
        ) : null}

        <PasskeyList passkeys={security.passkeys} busy={actions.busy} onRemove={remove} />

        <div className="flex flex-wrap gap-2">
          <AdminButton size="sm" variant="solid" onClick={() => setAdding(true)} disabled={actions.busy}>
            <KeyRound className="size-3.5" />
            Add a passkey
          </AdminButton>
          <AdminButton size="sm" onClick={signOutOthers} disabled={actions.busy}>
            <LogOut className="size-3.5" />
            Sign out everywhere
          </AdminButton>
        </div>
      </div>

      <AdminActionFeedback feedback={actions.feedback} />

      {adding ? <AddPasskeyDialog busy={actions.busy} onAdd={actions.add} onClose={() => setAdding(false)} /> : null}
      <ConfirmDialog dialog={confirmation.dialog} />
      {actions.identityDialog}
    </AdminCard>
  );
}
