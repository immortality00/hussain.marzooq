import type { Db } from "mongodb";
import { LICENCE_NAME, LICENCE_TEXT } from "@/lib/nft/licences";
import { rawCidOf } from "@/lib/nft/ipfs-cid";
import { NETWORK_LABEL, TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { mintingOpen, readCollectionSettings } from "./nft-collection";
import { listUnfinishedMints } from "./nft-drafts";

let licenceCid: Promise<string> | null = null;

/** The admin's NFT data: the collection's settings, mints not finished, and whether this site can mint. */
export async function loadAdminNft(db: Db) {
  licenceCid ??= rawCidOf(LICENCE_TEXT);
  const [settings, unfinished, cid] = await Promise.all([readCollectionSettings(db), listUnfinishedMints(db), licenceCid]);
  return {
    mintingOpen: mintingOpen(),
    network: TEZOS_CONTRACTS.network,
    networkLabel: NETWORK_LABEL[TEZOS_CONTRACTS.network],
    settings,
    unfinished,
    licence: { name: LICENCE_NAME, uri: `ipfs://${cid}` },
  };
}

export type AdminNft = Awaited<ReturnType<typeof loadAdminNft>>;
