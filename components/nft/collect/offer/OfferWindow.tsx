"use client";

import { useState } from "react";
import Link from "next/link";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import { editionSubline } from "../../lib";
import { CollectSheet } from "../CollectSheet";
import { useCollect, type Collect } from "../CollectProvider";
import { LineThumb } from "../LineThumb";
import { MoveResult } from "../move/MoveResult";
import { EMPTY_OFFER, OfferPanel } from "./OfferPanel";
import { useCanOffer } from "./useCanOffer";

/** The flipped card's offer, in its own pop-up (useOfferWindow): the form, then every step and how it went. */
export function OfferWindow({ items }: { items: PublicNftItem[] }) {
  const collect = useCollect();
  const item = collect?.offer.shown ? (items.find((entry) => entry.id === collect.offer.shown) ?? null) : null;
  if (!collect || !item) return null;
  return <OfferSheet key={item.id} collect={collect} item={item} />;
}

function OfferSheet({ collect, item }: { collect: Collect; item: PublicNftItem }) {
  const canOffer = useCanOffer(item);
  const [draft, setDraft] = useState(EMPTY_OFFER);
  const { moves, offer } = collect;
  const phase = moves.phaseOf(item.id);
  const edition = item.token?.facts?.edition;

  const footer =
    phase.kind !== "idle" ? (
      <MoveResult
        phase={phase}
        onAgain={() => moves.reset(item.id)}
        onDone={() => {
          offer.close();
          moves.reset(item.id);
        }}
      />
    ) : canOffer && edition ? (
      <OfferPanel
        draft={draft}
        onDraft={setDraft}
        floorMutez={edition.floorMutez}
        disabled={collect.busy}
        onOffer={(amountMutez, days) => void moves.start(item, { kind: "offer", amountMutez, days }, null)}
      />
    ) : (
      <p className="text-sm text-muted-foreground">This artwork can&apos;t take an offer now.</p>
    );

  return (
    <CollectSheet title="Make an offer" onClose={offer.close} footer={footer} focusForm>
      <div className="flex gap-3 py-3">
        <LineThumb item={item} />
        <div className="min-w-0 flex-1 space-y-1">
          <Link href={item.href} className="block pt-1 font-semibold wrap-anywhere hover:underline hover:underline-offset-4">
            {item.title || "An artwork"}
          </Link>
          <p className="text-xs text-muted-foreground">{editionSubline(item)}</p>
        </div>
      </div>
    </CollectSheet>
  );
}
