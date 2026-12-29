"use client";

import { useState } from "react";
import type { AdminActionFeedbackState } from "@/components/admin/action-feedback/AdminActionFeedback";
import { AdminButton } from "@/components/admin/AdminButton";
import { AdminCard } from "@/components/admin/AdminCard";
import { BulkActionBar } from "@/components/admin/bulk/BulkActionBar";
import { BulkCheckbox } from "@/components/admin/bulk/BulkCheckbox";
import { useBulkSelection } from "@/components/admin/bulk/useBulkSelection";
import type { AskConfirm } from "@/components/admin/choice-dialog/ConfirmDialog";
import { useConfirmIdentity } from "@/components/admin/security/useConfirmIdentity";
import { useAdminSlice } from "@/hooks/useAdminData";
import { useNow } from "@/hooks/useNow";
import { listedOffers } from "@/lib/nft/market-offers";
import { wayToAccept, type ChosenOffer } from "@/lib/nft/offer-answers";
import type { ContractsState } from "@/lib/server/nft-contracts-state";
import type { ChainAction } from "../useChainAction";
import { OfferDialog } from "./OfferDialog";
import { OfferRow } from "./OfferRow";
import { useOfferAnswers } from "./useOfferAnswers";
import { useOffers } from "./useOffers";

type Props = {
  contracts: ContractsState | null;
  /** The connected wallet: it accepts for the copies it holds itself. */
  me: string | null;
  action: ChainAction;
  ask: AskConfirm;
  setFeedback: (feedback: AdminActionFeedbackState) => void;
  /** An offer was answered: the wallet's copies are read again (a burn waits for the offers on it). */
  onAnswered: () => void;
};

const idOf = (chosen: ChosenOffer) => chosen.offer.key;

/**
 * Every offer collectors have made, on any artwork, in one place (Hussain, NFT3i Gate 2: "why i have to open the media to
 * accept or check offers ?"): the artwork's picture and name, the amount, who made it and until when. A row opens the
 * offer's pop-up; one offer or several ticked are accepted or declined in one wallet approval. Shown at once from what
 * the site keeps, then as the chain holds them. Offers made on objkt are among them (NFT3k), accepted for a copy in the
 * connected wallet; only their maker can end them.
 */
export function OffersSection({ contracts, me, action, ask, setFeedback, onAnswered }: Props) {
  const [nft] = useAdminSlice("nft");
  const identity = useConfirmIdentity();
  const { artworks, error, reading, reload } = useOffers(me);
  const [openId, setOpenId] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const now = useNow();

  const all: ChosenOffer[] = artworks.flatMap((artwork) =>
    listedOffers(artwork.offers, artwork.royalty, artwork.marketOffers).map((offer) => ({ artwork, offer }))
  );
  const selection = useBulkSelection(all.map(idOf));
  const chosen = all.filter((entry) => selection.isSelected(idOf(entry)));
  const declinable = chosen.filter(({ offer }) => offer.on === "site");
  const opened = all.find((entry) => idOf(entry) === openId) ?? null;

  const admin = contracts?.offers.administrator;
  const paused = contracts?.offers.paused === true;
  const at = new Date(now ?? 0);
  const answers = useOfferAnswers({
    action,
    ask,
    confirmIdentity: () => identity.check(),
    showError: (text) => setFeedback({ type: "err", text }),
    me,
    admin,
    minimumMutez: nft.settings.minimumPriceMutez,
  });

  /** One answer at a time; the pop-up closes once its question is answered, so the steps show on the page. */
  async function answer(kind: "accept" | "decline", offers: ChosenOffer[]) {
    setAsking(true);
    const done = await answers[kind](offers, () => setOpenId(null)).finally(() => setAsking(false));
    if (!done) return;
    selection.clear();
    onAnswered();
    await reload();
  }

  const busy = action.busy || !admin;
  const rowProps = (entry: ChosenOffer) => ({
    entry,
    now: at,
    way: admin && now !== null ? wayToAccept(entry, me, admin, at) : undefined,
    busy,
    paused,
    onAccept: () => void answer("accept", [entry]),
    onDecline: () => void answer("decline", [entry]),
  });

  return (
    <AdminCard
      title="Offers"
      focusId="offers"
      badge={
        all.length > 1 ? (
          <BulkCheckbox checked={selection.allSelected} indeterminate={selection.count > 0 && !selection.allSelected} onChange={selection.toggleAll} label="Select all offers" />
        ) : null
      }
      action={
        <AdminButton size="xs" disabled={action.busy || reading} onClick={() => void reload()}>
          {reading ? "Updating…" : error ? "Try again" : "Refresh"}
        </AdminButton>
      }
    >
      <BulkActionBar
        count={selection.count}
        busy={busy}
        onClear={selection.clear}
        actions={[
          ...(paused && declinable.length ? [] : [{ label: `Accept ${selection.count}`, onRun: () => answer("accept", chosen) }]),
          ...(declinable.length ? [{ label: `Decline ${declinable.length}`, tone: "danger" as const, onRun: () => answer("decline", declinable) }] : []),
        ]}
      />
      {error ? <p className="px-5 py-3 text-sm text-destructive">{error}</p> : null}
      {all.length ? (
        <ul className="divide-y">
          {all.map((entry) => (
            <OfferRow
              key={idOf(entry)}
              {...rowProps(entry)}
              selected={selection.isSelected(idOf(entry))}
              onSelect={() => selection.toggle(idOf(entry))}
              onOpen={() => setOpenId(idOf(entry))}
            />
          ))}
        </ul>
      ) : error ? null : (
        <p className="px-5 py-3 text-sm text-muted-foreground">No offers.</p>
      )}
      {opened ? <OfferDialog key={idOf(opened)} {...rowProps(opened)} closeOnEscape={!asking} onClose={() => setOpenId(null)} /> : null}
      {identity.dialog}
    </AdminCard>
  );
}
