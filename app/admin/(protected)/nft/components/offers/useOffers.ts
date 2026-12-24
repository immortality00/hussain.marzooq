"use client";

import { useCallback, useEffect, useState } from "react";
import { useAdminSlice } from "@/hooks/useAdminData";
import { readAllOffers } from "@/lib/client/nft-admin-api";
import { readPatiently } from "@/lib/client/nft-public-api";
import type { OfferedArtwork } from "@/lib/server/nft-offers";

const words = (failure: unknown) => (failure instanceof Error ? failure.message : "The offers could not be read.");

/**
 * Every offer holding tez: those the site keeps at once, then as the chain holds them — read when the page opens, for
 * another wallet (which copies it holds) and on `reload`. `reading` while the chain is being read.
 */
export function useOffers(wallet: string | null) {
  const [nft] = useAdminSlice("nft");
  const [live, setLive] = useState<OfferedArtwork[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(true);

  const reload = useCallback(async () => {
    setReading(true);
    try {
      setLive(await readAllOffers(wallet));
      setError(null);
    } catch (failure) {
      setError(words(failure));
    } finally {
      setReading(false);
    }
  }, [wallet]);

  useEffect(() => {
    let current = true;
    // The chain index is late now and then: asked again before the section says it failed.
    readPatiently(() => readAllOffers(wallet), () => current)
      .then(
        (read) => {
          if (!current) return;
          setLive(read);
          setError(null);
        },
        (failure: unknown) => current && setError(words(failure))
      )
      .finally(() => current && setReading(false));
    return () => {
      current = false;
    };
  }, [wallet]);

  return { artworks: live ?? nft.offered, error, reading, reload };
}
