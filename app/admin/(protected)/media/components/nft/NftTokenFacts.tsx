"use client";

import { WizardSummaryRow } from "@/components/admin/wizard/WizardSummaryRow";
import { mutezToTez, type MintRecord } from "@/lib/nft/mint-fields";
import { explorerUrl, objktTokenUrl } from "@/lib/nft/tezos-contracts";
import { remainingCopies, TOKEN_STATUS_LABEL, tokenStatus, type TokenChainState } from "@/lib/nft/token-state";
import type { NftOnchain } from "../../lib/types";

const gateway = (uri: string) => `https://gateway.pinata.cloud/ipfs/${uri.replace(/^ipfs:\/\//, "")}`;

function Link({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 wrap-anywhere">
      {children}
    </a>
  );
}

/** What the chain holds for a minted artwork, and what its token itself says (final, whatever the site says now). */
export function NftTokenFacts({ onchain, mint, chain }: { onchain: NftOnchain; mint: MintRecord | null; chain: TokenChainState | null }) {
  const edition = chain?.edition;
  const sale = chain?.sale;
  const status = chain ? TOKEN_STATUS_LABEL[tokenStatus(chain, new Date())] : "—";
  const editionText = edition
    ? edition.cap === 1
      ? "1/1"
      : edition.cap === null
        ? `Open until ${edition.mintEnd ? new Date(edition.mintEnd).toLocaleString() : "—"}`
        : `${edition.minted} of ${edition.cap} minted · ${remainingCopies(edition)} left`
    : "—";

  return (
    <dl className="grid gap-2 text-sm">
      <WizardSummaryRow label="Token" value={`#${onchain.tokenId} · ${onchain.network === "mainnet" ? "Mainnet" : "Shadownet"}`} />
      <WizardSummaryRow label="Status" value={status} />
      <WizardSummaryRow label="Edition" value={editionText} />
      <WizardSummaryRow label="Floor" value={edition ? `${mutezToTez(edition.floorMutez)} tez` : "—"} />
      {sale ? <WizardSummaryRow label="Price" value={`${mutezToTez(sale.priceMutez)} tez · ${sale.maxPerWallet} per wallet`} /> : null}
      {edition?.commercialFloorMutez != null ? (
        <WizardSummaryRow
          label="Commercial rights"
          value={
            edition.commercial
              ? "Sold"
              : chain?.commercialPriceMutez != null
                ? `${mutezToTez(chain.commercialPriceMutez)} tez`
                : `Floor ${mutezToTez(edition.commercialFloorMutez)} tez · no price`
          }
        />
      ) : null}
      {mint ? <WizardSummaryRow label="Token name" value={mint.name} /> : null}
      {mint?.description ? <WizardSummaryRow label="Token description" value={mint.description} /> : null}
      <div className="flex flex-wrap gap-x-4 gap-y-1 pt-2 text-xs text-muted-foreground">
        <Link href={objktTokenUrl(onchain.tokenId)}>objkt</Link>
        <Link href={explorerUrl(onchain.contract)}>Contract</Link>
        <Link href={explorerUrl(onchain.operationHash)}>Registration</Link>
        <Link href={gateway(onchain.metadataUri)}>Metadata</Link>
      </div>
    </dl>
  );
}
