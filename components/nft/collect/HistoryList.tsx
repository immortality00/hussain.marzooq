"use client";

import { useState } from "react";
import { historyLabel, type HistoryRow } from "@/lib/nft/history";
import { FREE_MUTEZ } from "@/lib/nft/mint-fields";
import { explorerUrl } from "@/lib/nft/tezos-contracts";
import { localDateTime } from "@/lib/nft/time-left";
import { TezPrice } from "./TezPrice";
import { QUIET_LINK, WalletLink } from "./WalletLink";

const SHOWN = 8;

function Row({ entry }: { entry: HistoryRow }) {
  const between = entry.event === "sent" || entry.event === "resale-sold" || (entry.event === "offer-accepted" && entry.other !== null);
  return (
    <li className="space-y-1 border-t border-border py-2.5 first:border-t-0 first:pt-0 last:pb-0">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-medium">{historyLabel(entry)}</span>
        {entry.priceMutez !== null ? (
          <span className="shrink-0 font-semibold">
            {/* Several copies of a free artwork (1 mutez each) are Free too, as its listing is. */}
            <TezPrice mutez={entry.priceMutez} currency={entry.wrapped ? "oXTZ" : "XTZ"} free={entry.priceMutez <= (entry.quantity ?? 1) * FREE_MUTEZ} />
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

/** An artwork's history, newest first: the first few, then Show all. In its window and an offer's pop-up in the admin. */
export function HistoryList({ rows }: { rows: HistoryRow[] }) {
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
