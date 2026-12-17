"use client";

import { useState } from "react";
import { historyLabel, type HistoryRow } from "@/lib/nft/history";
import { explorerUrl } from "@/lib/nft/tezos-contracts";
import { localDateTime } from "@/lib/nft/time-left";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import { NftBox } from "../NftBox";
import { ResaleRows } from "./resale/ResaleRows";
import { FREE_MUTEZ } from "@/lib/nft/mint-fields";
import { TezPrice } from "./TezPrice";
import { listingsOf, type ArtworkActivity } from "./useArtworkActivity";
import { QUIET_LINK, WalletLink } from "./WalletLink";

const SHOWN = 8;

function Row({ entry }: { entry: HistoryRow }) {
  const between = entry.event === "sent" || entry.event === "resale-sold";
  return (
    <li className="space-y-1 border-t border-border py-2.5 first:border-t-0 first:pt-0 last:pb-0">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-medium">{historyLabel(entry)}</span>
        {entry.priceMutez !== null ? (
          <span className="shrink-0 font-semibold">
            {/* Several copies of a free artwork (1 mutez each) are Free too, as its listing is. */}
            <TezPrice mutez={entry.priceMutez} free={entry.priceMutez <= (entry.quantity ?? 1) * FREE_MUTEZ} />
          </span>
        ) : null}
      </div>
      <div className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
        {between && entry.event === "sent" ? (
          <span>
            <WalletLink address={entry.who} /> → <WalletLink address={entry.other} />
          </span>
        ) : between ? (
          <span>
            <WalletLink address={entry.other} /> → <WalletLink address={entry.who} />
          </span>
        ) : (
          <WalletLink address={entry.who} />
        )}
        <a href={explorerUrl(entry.hash)} target="_blank" rel="noopener noreferrer" data-no-transition className={QUIET_LINK}>
          {localDateTime(entry.at)}
        </a>
      </div>
    </li>
  );
}

function History({ rows }: { rows: HistoryRow[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, SHOWN);
  return (
    <>
      <ol>
        {shown.map((entry) => (
          <Row key={`${entry.hash}-${entry.event}-${entry.who}`} entry={entry} />
        ))}
      </ol>
      {rows.length > SHOWN && !all ? (
        <button type="button" onClick={() => setAll(true)} className="hm-press hm-press-quick mt-3 text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground">
          Show all {rows.length}
        </button>
      ) : null}
    </>
  );
}

/**
 * An artwork minted here, as the chain tells it (NFT3c Gate 2): collectors' resale listings of it — found by
 * objkt's indexer on any Tezos marketplace, only those that pay the royalty, and bought here on objkt's (NFT3h) —
 * and its history: created, listed, collected, sent, resold; when, by whom, for how much. Read by the window
 * (useArtworkActivity).
 */
export function NftActivity({ item, activity }: { item: PublicNftItem; activity: ArtworkActivity }) {
  if (activity.state === "none") return null;
  const resale = listingsOf(item, activity);
  return (
    <>
      {resale.length ? (
        <NftBox title="In secondary">
          <ResaleRows item={item} listings={resale} />
        </NftBox>
      ) : null}
      <NftBox title="History">
        {activity.state === "reading" ? (
          <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <span aria-hidden className="hm-spinner [--hm-spinner-size:0.875rem]" />
            Reading the chain…
          </p>
        ) : activity.state === "failed" ? (
          <p className="text-sm text-muted-foreground">{activity.error}</p>
        ) : activity.data.history.length ? (
          <History rows={activity.data.history} />
        ) : (
          <p className="text-sm text-muted-foreground">Nothing yet.</p>
        )}
      </NftBox>
    </>
  );
}
