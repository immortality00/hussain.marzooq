import type { Db } from "mongodb";
import { LICENCE_NAME, LICENCE_TEXT } from "@/lib/nft/licences";
import { rawCidOf } from "@/lib/nft/ipfs-cid";
import { NETWORK_LABEL, TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { mintingOpen, readCollectionSettings } from "./nft-collection";
import { listUnfinishedMints } from "./nft-drafts";
import { readKeptContracts } from "./nft-kept";
import { keptOfferedArtworks } from "./nft-offers";

let licenceCid: Promise<string> | null = null;

/**
 * The admin's NFT data: the collection's settings, mints not finished, whether this site can mint, and what the chain
 * last said of the offers and the contracts — shown at once; the Collections page reads the chain behind it.
 */
export async function loadAdminNft(db: Db) {
  licenceCid ??= rawCidOf(LICENCE_TEXT);
  const [settings, unfinished, cid, offered, chain] = await Promise.all([
    readCollectionSettings(db),
    listUnfinishedMints(db),
    licenceCid,
    keptOfferedArtworks(db),
    readKeptContracts(db),
  ]);
  return {
    mintingOpen: mintingOpen(),
    network: TEZOS_CONTRACTS.network,
    networkLabel: NETWORK_LABEL[TEZOS_CONTRACTS.network],
    settings,
    unfinished,
    offered,
    chain,
    licence: { name: LICENCE_NAME, uri: `ipfs://${cid}` },
  };
}

export type AdminNft = Awaited<ReturnType<typeof loadAdminNft>>;
