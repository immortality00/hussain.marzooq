"use client";

import { useCallback, useEffect, useState } from "react";
import { useAdminSlice } from "@/hooks/useAdminData";
import { readChain } from "@/lib/client/nft-admin-api";
import { readPatiently } from "@/lib/client/nft-public-api";
import type { ContractsState } from "@/lib/server/nft-contracts-state";

export type ChainRead = { contracts: ContractsState; balances: Record<string, number> };

const readError = (failure: unknown) => (failure instanceof Error ? failure.message : "The chain could not be read.");

/**
 * The contracts and the wallets' balances: as the site last read them at once, then as the chain holds them, read on
 * open and on `reload`. `live` once they are the chain's own: the steps a wallet can take are only worked out then.
 */
export function useChainRead() {
  const [nft] = useAdminSlice("nft");
  const [read, setRead] = useState<ChainRead | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(true);

  const reload = useCallback(async () => {
    setReading(true);
    try {
      setRead(await readChain());
      setError(null);
    } catch (failure) {
      setError(readError(failure));
    } finally {
      setReading(false);
    }
  }, []);

  useEffect(() => {
    let current = true;
    // The chain index is late now and then: asked again before the page says it failed.
    readPatiently(readChain, () => current)
      .then(
        (chain) => current && setRead(chain),
        (failure: unknown) => current && setError(readError(failure))
      )
      .finally(() => current && setReading(false));
    return () => {
      current = false;
    };
  }, []);

  return { chain: read ?? nft.chain, live: read !== null, error, reading, reload };
}
