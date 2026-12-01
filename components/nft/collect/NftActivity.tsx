"use client";

import { useEffect, useState } from "react";
import { buttonClasses } from "@/components/shared/Button";
import { readActivity, type ArtworkActivityReply } from "@/lib/client/nft-public-api";
import { historyLabel, marketplaceName, type HistoryRow, type ResaleListing } from "@/lib/nft/history";
import { explorerUrl, shortWallet, TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import { NftBox } from "../NftBox";
import { TezPrice } from "./TezPrice";

const SHOWN = 8;
const LINK = "underline-offset-4 hover:text-foreground hover:underline";

/** A wallet as the history names it: the artist's own by his name, any other by its short address. */
function Who({ address }: { address: string | null }) {
  if (!address) return null;
  return (
    <a href={explorerUrl(address)} target="_blank" rel="noopener noreferrer" data-no-transition className={LINK}>
      {address === TEZOS_CONTRACTS.creator ? "Hussain Marzooq" : <span className="font-mono">{shortWallet(address)}</span>}
    </a>
  );
}

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

function Row({ entry }: { entry: HistoryRow }) {
  const between = entry.event === "sent" || entry.event === "resale-sold";
  return (
    <li className="space-y-1 border-t border-border py-2.5 first:border-t-0 first:pt-0 last:pb-0">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-medium">{historyLabel(entry)}</span>
        {entry.priceMutez !== null ? (
          <span className="shrink-0 font-semibold">
            <TezPrice mutez={entry.priceMutez} />
          </span>
        ) : null}
      </div>
      <div className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
        {between && entry.event === "sent" ? (
          <span>
            <Who address={entry.who} /> → <Who address={entry.other} />
          </span>
        ) : between ? (
          <span>
            <Who address={entry.other} /> → <Who address={entry.who} />
          </span>
        ) : (
          <Who address={entry.who} />
        )}
        <a href={explorerUrl(entry.hash)} target="_blank" rel="noopener noreferrer" data-no-transition className={LINK}>
          {when(entry.at)}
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

function Resale({ listings, href }: { listings: ResaleListing[]; href: string }) {
  return (
    <ol>
      {listings.map((listing) => (
        <li key={`${listing.seller}-${listing.priceMutez}-${listing.marketplace}`} className="flex flex-wrap items-center justify-between gap-3 border-t border-border py-2.5 first:border-t-0 first:pt-0 last:pb-0">
          <div className="min-w-0 text-sm">
            <div className="font-semibold">
              <TezPrice mutez={listing.priceMutez} />
              {listing.editions > 1 ? <span className="font-normal text-muted-foreground"> · {listing.editions} copies</span> : null}
            </div>
            <div className="text-xs text-muted-foreground">
              <Who address={listing.seller} /> · {marketplaceName(listing.marketplace)}
            </div>
          </div>
          <a href={href} target="_blank" rel="noopener noreferrer" data-no-transition className={buttonClasses("ghost", "shrink-0 px-4 py-2 text-xs")}>
            Buy on {marketplaceName(listing.marketplace)}
          </a>
        </li>
      ))}
    </ol>
  );
}

/**
 * An artwork minted here, as the chain tells it (NFT3c Gate 2): collectors' resale listings of it — found by
 * objkt's indexer on any Tezos marketplace, only those that pay the royalty — and its history: created, listed,
 * collected, sent, resold; when, by whom, for how much. Read when the window opens it.
 */
export function NftActivity({ item }: { item: PublicNftItem }) {
  const [read, setRead] = useState<{ id: string; data: ArtworkActivityReply | null; error: string | null } | null>(null);

  useEffect(() => {
    let live = true;
    readActivity(item.id)
      .then((data) => live && setRead({ id: item.id, data, error: null }))
      .catch((error: unknown) => live && setRead({ id: item.id, data: null, error: error instanceof Error ? error.message : "The history couldn't be read." }));
    return () => {
      live = false;
    };
  }, [item.id]);

  const current = read?.id === item.id ? read : null;
  const resale = current?.data?.resale ?? [];
  return (
    <>
      {resale.length && item.token ? (
        <NftBox title="From collectors">
          <Resale listings={resale} href={item.token.objktUrl} />
        </NftBox>
      ) : null}
      <NftBox title="History">
        {!current ? (
          <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <span aria-hidden className="hm-spinner [--hm-spinner-size:0.875rem]" />
            Reading the chain…
          </p>
        ) : current.error ? (
          <p className="text-sm text-muted-foreground">{current.error}</p>
        ) : current.data?.history.length ? (
          <History rows={current.data.history} />
        ) : (
          <p className="text-sm text-muted-foreground">Nothing yet.</p>
        )}
      </NftBox>
    </>
  );
}
