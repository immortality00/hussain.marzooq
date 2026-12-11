"use client";

import { useState } from "react";
import { AdminButton } from "@/components/admin/AdminButton";
import { adminInputClasses } from "@/components/admin/admin-input";
import { AddressGroups, AddressWarnings } from "@/components/nft/AddressGroups";
import { ModalPortal } from "@/components/shared/ModalPortal";
import { verifyRecipient } from "@/lib/client/recipient-check";
import { BURN_WORD, burnTyped, burnWarnings } from "@/lib/nft/burn-warning";
import { countOf } from "@/lib/plural";
import type { WalletCopy } from "@/lib/server/nft-wallet-copies";

export type ChosenCopy = { copy: WalletCopy; amount: number };

type Props = {
  mode: "send" | "burn";
  chosen: ChosenCopy[];
  /** The connected wallet, which holds the copies and signs. */
  me: string;
  busy: boolean;
  onClose: () => void;
  /** Send: the checked recipient. Burn: called once the word is typed. */
  onConfirm: (to: string | null) => void;
};

function what(chosen: ChosenCopy[]) {
  const copies = chosen.reduce((sum, { amount }) => sum + amount, 0);
  return chosen.length === 1 ? `${countOf(copies, "copy", "copies")} of “${chosen[0].copy.title}”` : `${copies} copies of ${chosen.length} artworks`;
}

/**
 * Send or burn the copies ticked in Copies in this wallet. Send checks the address before anything else opens
 * (verifyRecipient) and shows it back in full; burn shows what is lost and waits for the word. The card then asks
 * Face ID or the password, and the wallet.
 */
export function CopyMoveDialog({ mode, chosen, me, busy, onClose, onConfirm }: Props) {
  const [to, setTo] = useState("");
  const [typed, setTyped] = useState("");
  const [checking, setChecking] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [ready, setReady] = useState<{ address: string; warnings: string[] } | null>(null);
  const commercial = chosen.some(({ copy }) => copy.commercial);
  const heading = `${mode === "send" ? "Send" : "Burn"} ${what(chosen)}`;

  async function check() {
    setChecking(true);
    setRefusal(null);
    try {
      const verdict = await verifyRecipient(me, to);
      if (verdict.ok) setReady({ address: verdict.address, warnings: verdict.warnings });
      else setRefusal(verdict.text);
    } catch (error) {
      setRefusal(error instanceof Error ? error.message : "The address couldn't be checked. Try again.");
    } finally {
      setChecking(false);
    }
  }

  const amount = chosen.reduce((sum, item) => sum + item.amount, 0);
  const single = chosen.length === 1 && chosen[0].copy.cap === 1;

  return (
    <ModalPortal onClose={onClose} label={heading} className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4">
      <form
        className="w-full max-w-lg space-y-3 rounded-2xl border bg-background p-5 shadow-xl"
        onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault();
          if (mode === "burn") {
            if (burnTyped(typed)) onConfirm(null);
          } else if (ready) onConfirm(ready.address);
          else void check();
        }}
      >
        <p className="text-sm font-semibold wrap-anywhere">{heading}</p>

        {mode === "burn" ? (
          <>
            <div className="space-y-1 rounded-xl bg-destructive/10 px-4 py-3 text-sm ring-1 ring-destructive/30">
              {burnWarnings({ amount, single, commercial }).map((line, index) => (
                <p key={line} className={index === 0 ? "font-semibold" : undefined}>
                  {line}
                </p>
              ))}
            </div>
            <label className="block space-y-1.5 text-sm">
              <span className="font-medium">Type {BURN_WORD} to burn</span>
              <input
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={20}
                autoFocus
                className={adminInputClasses()}
              />
            </label>
          </>
        ) : ready ? (
          <>
            <p className="text-sm text-muted-foreground">To</p>
            <AddressGroups address={ready.address} />
            <AddressWarnings warnings={commercial ? [...ready.warnings, "The commercial rights go with it."] : ready.warnings} />
          </>
        ) : (
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium">Send to</span>
            <input
              value={to}
              onChange={(event) => setTo(event.target.value)}
              placeholder="tz1…"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              maxLength={120}
              autoFocus
              aria-invalid={refusal ? true : undefined}
              className={adminInputClasses("md", "font-mono")}
            />
          </label>
        )}

        {refusal ? (
          <p role="alert" className="text-sm text-destructive">
            {refusal}
          </p>
        ) : null}

        <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
          <AdminButton onClick={ready && mode === "send" ? () => setReady(null) : onClose}>{ready && mode === "send" ? "Back" : "Cancel"}</AdminButton>
          {mode === "burn" ? (
            <AdminButton type="submit" variant="danger" disabled={busy || !burnTyped(typed)}>
              Burn
            </AdminButton>
          ) : ready ? (
            <AdminButton type="submit" variant="solid" disabled={busy}>
              Send
            </AdminButton>
          ) : (
            <AdminButton type="submit" variant="solid" disabled={busy || checking || !to.trim()}>
              {checking ? "Checking…" : "Check address"}
            </AdminButton>
          )}
        </div>
      </form>
    </ModalPortal>
  );
}
