"use client";

import type { ReactNode } from "react";
import { DetailRows } from "@/components/media/DetailParts";
import { TZKT_CREDIT } from "@/lib/nft/tezos-contracts";
import type { PublicNftToken } from "@/lib/server/public-nft-token";

function Out({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 wrap-anywhere">
      {children}
    </a>
  );
}

/** An artwork minted here, as the chain holds it: where its token lives, its licence, its rights, and the copies left in circulation once any is burned. */
export function NftTokenRows({ token }: { token: PublicNftToken }) {
  // Shown only once a copy has been burned: the edition still counts burned copies as minted.
  const minted = token.facts?.edition?.minted ?? null;
  const circulating = token.burned > 0 && minted !== null ? Math.max(0, minted - token.burned) : null;
  return (
    <div className="space-y-3">
      <DetailRows
        rows={[
          ["Network", token.network],
          ["Contract", <Out key="contract" href={token.contractUrl}>{token.contract}</Out>],
          ["Token", <Out key="token" href={token.tokenUrl}>#{token.tokenId}</Out>],
          ["Royalty", token.royaltyPercent !== null ? `${token.royaltyPercent}%` : null],
          ["Licence", token.licenceUrl && token.licenceName ? <Out key="licence" href={token.licenceUrl}>{token.licenceName}</Out> : null],
          ["Commercial", token.commercialRights === "sold" ? "Rights sold" : token.commercialRights === "offered" ? "Rights available" : null],
          ["In circulation", circulating !== null ? String(circulating) : null],
        ]}
      />
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {token.metadataUrl ? <Out href={token.metadataUrl}>Metadata</Out> : null}
        <Out href={token.objktUrl}>objkt</Out>
        <Out href={TZKT_CREDIT.href}>{TZKT_CREDIT.text}</Out>
      </div>
    </div>
  );
}

/** The token's history log, only the records this site added on-chain. */
export function NftHistoryRows({ history }: { history: PublicNftToken["history"] }) {
  return (
    <ul className="space-y-2.5 text-sm">
      {history.map((record, index) => (
        <li key={index} className="wrap-anywhere">
          {record.text}
          {record.url ? (
            <span className="block text-xs text-muted-foreground">
              <Out href={record.url}>Link</Out>
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
