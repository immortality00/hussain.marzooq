"use client";

import { useCallback, useEffect, useState } from "react";
import { readChain } from "@/lib/client/nft-admin-api";
import type { ContractsState } from "@/lib/server/nft-contracts-state";

export type ChainRead = { contracts: ContractsState; balances: Record<string, number> };

const readError = (failure: unknown) => (failure instanceof Error ? failure.message : "The chain could not be read.");

/** The contracts and the wallets' balances as the chain holds them, read once on open; `reload` reads them again. */
export function useChainRead() {
  const [chain, setChain] = useState<ChainRead | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setChain(await readChain());
      setError(null);
    } catch (failure) {
      setError(readError(failure));
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    readChain().then(
      (read) => {
        if (!cancelled) setChain(read);
      },
      (failure: unknown) => {
        if (!cancelled) setError(readError(failure));
      }
    );
    return () => {
      cancelled = true;
    };
  }, []);

  return { chain, error, reload };
}
