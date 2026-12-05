"use client";

import { useState } from "react";
import { useAdminAction } from "@/hooks/useAdminAction";
import { setAdminSlice } from "@/lib/client/admin-store";
import { addPasskey, removePasskey, signOutEverywhere } from "@/lib/client/admin-security-api";
import type { AdminSecurity } from "@/lib/server/admin-security-state";
import { useConfirmIdentity } from "./useConfirmIdentity";

type Outcome = "done" | "cancelled" | "failed";

/** The Security card's changes. Removing a passkey and signing out everywhere carry Face ID / Touch ID (or the
 * password) for the server to check; render `identityDialog` for the password. */
export function useAdminSecurity() {
  const [busy, setBusy] = useState(false);
  const { feedback, notify, run } = useAdminAction({ autoDismiss: true });
  const identity = useConfirmIdentity();

  async function act(fn: () => Promise<AdminSecurity | null | void | "cancelled">, successText: string) {
    let outcome = "failed" as Outcome;
    setBusy(true);
    const security = await run(async () => {
      const result = await fn();
      outcome = result === "cancelled" ? "cancelled" : "done";
      return result === "cancelled" ? null : result;
    });
    if (outcome === "done") notify("ok", successText);
    if (security) setAdminSlice("security", security);
    setBusy(false);
    return outcome === "done";
  }

  async function guarded<T>(change: (answer: NonNullable<Awaited<ReturnType<typeof identity.answer>>>) => Promise<T>) {
    const answer = await identity.answer();
    return answer ? change(answer) : ("cancelled" as const);
  }

  return {
    busy,
    feedback,
    identityDialog: identity.dialog,
    add: (password: string) => act(() => addPasskey(password), "Passkey added."),
    remove: (id: string) => act(() => guarded((answer) => removePasskey(id, answer)), "Passkey removed."),
    signOutOthers: () =>
      act(() => guarded(async (answer) => void (await signOutEverywhere(answer))), "Every other device is signed out."),
  };
}
