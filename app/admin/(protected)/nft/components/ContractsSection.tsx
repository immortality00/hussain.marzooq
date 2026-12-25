"use client";

import type { ReactNode } from "react";
import { AdminCard } from "@/components/admin/AdminCard";
import { TZKT_CREDIT } from "@/lib/nft/tezos-contracts";
import type { ContractsState } from "@/lib/server/nft-contracts-state";
import { ChainAddress, ChainFact, ChainRow } from "./ChainRow";
import { MintersRow } from "./MintersRow";
import { RoyaltiesFact, RoyaltiesWaiting } from "./RoyaltiesWaiting";
import { allSalesPaused, SalesBlock, SalesState } from "./SalesBlock";
import type { ChainAction } from "./useChainAction";

type Props = {
  contracts: ContractsState | null;
  me: string | null;
  now: number;
  action: ChainAction;
  status: ReactNode;
};

/** The chain's four contracts and what can be changed on them; TzKT's credit in the title row, since every figure
 * here is read through it. */
export function ContractsSection({ contracts, me, now, action, status }: Props) {
  return (
    <AdminCard
      title="Contracts"
      focusId="contracts"
      action={
        <a
          href={TZKT_CREDIT.href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs text-muted-foreground underline underline-offset-4"
        >
          {TZKT_CREDIT.text}
        </a>
      }
    >
      {contracts ? (
        <div className="divide-y">
          <ChainRow
            title="Collection"
            focusId="collection"
            aside={<ChainFact mono>{contracts.collection.nextTokenId} registered</ChainFact>}
          >
            <ChainAddress value={contracts.collection.address} />
          </ChainRow>
          <MintersRow contracts={contracts} me={me} now={now} action={action} />
          <ChainRow title="Sale" focusId="sale" aside={<SalesState paused={allSalesPaused(contracts)} />}>
            <ChainAddress value={contracts.sale.address} />
            <SalesBlock contracts={contracts} me={me} action={action} />
          </ChainRow>
          <ChainRow title="Offers" focusId="offers-contract">
            <ChainAddress value={contracts.offers.address} />
          </ChainRow>
          <ChainRow title="Payout" focusId="payout-contract" aside={<RoyaltiesFact payout={contracts.payout} />}>
            <ChainAddress value={contracts.payout.address} />
            <RoyaltiesWaiting payout={contracts.payout} me={me} action={action} />
          </ChainRow>
        </div>
      ) : (
        status
      )}
    </AdminCard>
  );
}
