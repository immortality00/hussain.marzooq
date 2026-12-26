"use client";

import { useCallback, useEffect, useState } from "react";
import type { AdminActionFeedbackState } from "@/components/admin/action-feedback/AdminActionFeedback";
import { AdminButton } from "@/components/admin/AdminButton";
import { AdminCard } from "@/components/admin/AdminCard";
import { BulkCheckbox } from "@/components/admin/bulk/BulkCheckbox";
import { useBulkSelection } from "@/components/admin/bulk/useBulkSelection";
import { useConfirmIdentity } from "@/components/admin/security/useConfirmIdentity";
import { QuantityStepper } from "@/components/nft/collect/QuantityStepper";
import { readWalletCopies, refreshMintedToken } from "@/lib/client/nft-admin-api";
import { readPatiently } from "@/lib/client/nft-public-api";
import { burnCall, transferCall } from "@/lib/nft/contract-calls";
import { SiteRefusal } from "@/lib/nft/contract-errors";
import { offersCount, offersHoldingText } from "@/lib/nft/offers";
import { shortWallet } from "@/lib/nft/tezos-contracts";
import { countOf } from "@/lib/plural";
import type { WalletCopy } from "@/lib/server/nft-wallet-copies";
import { CopyMoveDialog, type ChosenCopy } from "./CopyMoveDialog";
import type { ChainAction } from "./useChainAction";

type Props = {
  /** The connected wallet; nothing to show without one. */
  me: string | null;
  action: ChainAction;
  setFeedback: (feedback: AdminActionFeedbackState) => void;
};

// Each wallet's copies as last read in this visit: shown at once when it connects again, then read from the chain.
const lastRead = new Map<string, WalletCopy[]>();

const keyOf = (copy: WalletCopy) => String(copy.tokenId);

function heldLine(copy: WalletCopy): string {
  const of = copy.cap !== null && copy.cap > 1 ? ` of ${copy.cap}` : "";
  const offers = copy.offers ? ` · ${offersCount(copy.offers)} holding tez` : "";
  return `Token #${copy.tokenId} · holds ${copy.count}${of}${copy.commercial ? " · commercial rights" : ""}${offers}${copy.mediaId ? "" : " · not on the site"}`;
}

/** Copies can't be burned while offers on their artwork hold tez (NFT3i): the first one in the way, as words. */
function burnBlocked(list: WalletCopy[]): string | null {
  const held = list.find((copy) => copy.offers > 0);
  return held ? offersHoldingText(held.offers, `“${held.title}”`) : null;
}

/**
 * The connected wallet's copies of the collection, read from TzKT, each with Send and Burn; several ticked go in one
 * signature. Only copies this wallet holds can move (no function touches a collector's). Every send and burn asks
 * Face ID or the password first, then the wallet; once the chain confirms, each artwork is read again, so the site's
 * counts follow.
 */
export function WalletCopies({ me, action, setFeedback }: Props) {
  const identity = useConfirmIdentity();
  const [copies, setCopies] = useState<WalletCopy[] | null>(me ? (lastRead.get(me) ?? null) : null);
  const [error, setError] = useState<string | null>(null);
  const [amounts, setAmounts] = useState<Record<string, number>>({});
  const [dialog, setDialog] = useState<{ mode: "send" | "burn"; chosen: ChosenCopy[] } | null>(null);
  const selection = useBulkSelection((copies ?? []).map(keyOf));

  const read = useCallback(
    (wallet: string) =>
      readPatiently(() => readWalletCopies(wallet), () => true).then(
        (list) => {
          setError(null);
          setCopies(list);
          lastRead.set(wallet, list);
        },
        (failure: unknown) => setError(failure instanceof Error ? failure.message : "The wallet's copies could not be read.")
      ),
    []
  );

  // Keyed by the connected wallet (TezosChain), so another wallet's copies start from nothing.
  useEffect(() => {
    if (me) void read(me);
  }, [me, read]);

  if (!me) return null;

  const amountOf = (copy: WalletCopy) => Math.min(Math.max(1, amounts[keyOf(copy)] ?? 1), copy.count);
  const chosenOf = (list: WalletCopy[]): ChosenCopy[] => list.map((copy) => ({ copy, amount: amountOf(copy) }));
  const open = (mode: "send" | "burn", list: WalletCopy[]) => setDialog({ mode, chosen: chosenOf(list) });

  async function moveCopies(to: string | null) {
    if (!dialog || !me) return;
    const { mode, chosen } = dialog;
    try {
      if (!(await identity.check())) return;
    } catch (failure) {
      setFeedback({ type: "err", text: `Not done: ${failure instanceof Error ? failure.message : "Face ID or the password wasn't accepted."}` });
      return;
    }
    const moves = chosen.map(({ copy, amount }) => ({ tokenId: copy.tokenId, amount }));
    const total = moves.reduce((sum, move) => sum + move.amount, 0);
    setDialog(null);
    const done = await action.run({
      question: null,
      calls: async () => {
        // Read again right before the wallet opens: an offer made since the list was read still stops a burn.
        if (mode === "burn") {
          const fresh = await readWalletCopies(me);
          const blocked = burnBlocked(fresh.filter((copy) => moves.some((move) => move.tokenId === copy.tokenId)));
          if (blocked) throw new SiteRefusal(blocked);
        }
        return [mode === "send" && to ? transferCall(me, to, moves) : burnCall(me, moves)];
      },
      done: mode === "send" && to ? `${countOf(total, "copy", "copies")} sent to ${shortWallet(to)}.` : `${countOf(total, "copy", "copies")} burned.`,
      forArtwork: true,
      afterConfirmed: (hash) =>
        Promise.all(chosen.flatMap(({ copy }) => (copy.mediaId ? [refreshMintedToken(copy.mediaId, hash)] : []))),
    });
    if (done) {
      selection.clear();
      await read(me);
    }
  }

  const ticked = (copies ?? []).filter((copy) => selection.isSelected(keyOf(copy)));
  const head =
    ticked.length > 1 ? (
      <div className="flex gap-2">
        <AdminButton size="xs" disabled={action.busy} onClick={() => open("send", ticked)}>
          Send {ticked.length}
        </AdminButton>
        <AdminButton size="xs" variant="danger" disabled={action.busy || burnBlocked(ticked) !== null} onClick={() => open("burn", ticked)}>
          Burn {ticked.length}
        </AdminButton>
      </div>
    ) : (
      <AdminButton size="xs" disabled={action.busy} onClick={() => void read(me)}>
        Refresh
      </AdminButton>
    );

  return (
    <AdminCard title="Copies in this wallet" focusId="copies" action={head}>
      {error ? (
        <p className="px-5 py-3 text-sm text-destructive">{error}</p>
      ) : copies === null ? (
        <p className="px-5 py-3 text-sm text-muted-foreground">Reading the chain…</p>
      ) : copies.length === 0 ? (
        <p className="px-5 py-3 text-sm text-muted-foreground">This wallet holds no copies of the collection.</p>
      ) : (
        <ul className="divide-y px-5">
          {copies.map((copy) => (
            <li key={keyOf(copy)} className="flex flex-wrap items-center gap-3 py-2.5">
              <BulkCheckbox checked={selection.isSelected(keyOf(copy))} onChange={() => selection.toggle(keyOf(copy))} label={`Select ${copy.title}`} />
              <div className="min-w-0 flex-1 basis-40">
                <p className="text-sm font-medium wrap-anywhere">{copy.title}</p>
                <p className="text-xs text-muted-foreground">{heldLine(copy)}</p>
              </div>
              {copy.count > 1 ? (
                <QuantityStepper
                  value={amountOf(copy)}
                  max={copy.count}
                  disabled={action.busy}
                  onChange={(value) => setAmounts((current) => ({ ...current, [keyOf(copy)]: value }))}
                />
              ) : null}
              <div className="flex gap-2">
                <AdminButton size="xs" disabled={action.busy} onClick={() => open("send", [copy])}>
                  Send
                </AdminButton>
                <AdminButton size="xs" variant="danger" disabled={action.busy || copy.offers > 0} onClick={() => open("burn", [copy])}>
                  Burn
                </AdminButton>
              </div>
            </li>
          ))}
        </ul>
      )}
      {dialog ? (
        <CopyMoveDialog mode={dialog.mode} chosen={dialog.chosen} me={me} busy={action.busy} onClose={() => setDialog(null)} onConfirm={(to) => void moveCopies(to)} />
      ) : null}
      {identity.dialog}
    </AdminCard>
  );
}
