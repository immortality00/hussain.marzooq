import { useCallback, useEffect, useState } from "react";
import { readTokenOffers } from "@/lib/client/nft-admin-api";
import { readPatiently } from "@/lib/client/nft-public-api";
import type { ArtworkOffers } from "@/lib/server/nft-offers";

/** The offers holding tez on a minted artwork, read when its panel opens and again after each action (NFT3i). */
export function useTokenOffers(mediaId: string) {
  const [offers, setOffers] = useState<ArtworkOffers | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(
    () =>
      readTokenOffers(mediaId).then(
        (read) => {
          setOffers(read);
          setError(null);
          return read;
        },
        (failure: unknown) => {
          setError(failure instanceof Error ? failure.message : "The offers could not be read.");
          return null;
        }
      ),
    [mediaId]
  );

  useEffect(() => {
    let live = true;
    // The chain index is late now and then: the first read is asked again before the panel says it failed.
    readPatiently(() => readTokenOffers(mediaId), () => live).then(
      (read) => live && setOffers(read),
      (failure: unknown) => live && setError(failure instanceof Error ? failure.message : "The offers could not be read.")
    );
    return () => {
      live = false;
    };
  }, [mediaId]);

  return { offers, error, reload };
}

export type TokenOffers = ReturnType<typeof useTokenOffers>;
