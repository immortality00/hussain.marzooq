import type { Db } from "mongodb";
import { ipfsGatewayUrl } from "@/lib/nft/ipfs-cid";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { nftDrafts } from "./nft-drafts";
import { tzktTokenFacts } from "./tzkt";

// The name of an artwork the media library doesn't have: one on the chain a moment before it is saved here, or minted
// from another copy of the site (the test site's, which the live watch also hears about). A notification says the
// artwork's name, never its number (Hussain, 2026-12-25), so each place that can know it is asked in turn.

const FILE_TIMEOUT_MS = 5_000;
const FILE_MAX = 64 * 1024;

const nameOf = (value: unknown): string | null => {
  const name = typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim() : "";
  return name || null;
};

/** What an artwork nobody can name is called in a list. */
export const unnamedArtwork = (tokenId: number) => `Artwork #${tokenId}`;

/** An item's title, or null when it has none. */
export const libraryTitle = (doc: { title?: unknown } | null | undefined) =>
  typeof doc?.title === "string" && doc.title.trim() ? doc.title : null;

/** The name in the artwork's pinned metadata: there from the moment it is minted, before TzKT has read it. */
async function pinnedName(uri: string): Promise<string | null> {
  const address = ipfsGatewayUrl(uri);
  if (!address) return null;
  try {
    const response = await fetch(address, { cache: "no-store", signal: AbortSignal.timeout(FILE_TIMEOUT_MS) });
    const body = response.ok ? await response.text() : "";
    return body && body.length <= FILE_MAX ? nameOf((JSON.parse(body) as { name?: unknown } | null)?.name) : null;
  } catch {
    return null;
  }
}

/**
 * Names for artworks the media library has no title for, by token id: their mint's draft, else what their own metadata
 * says. `metadataUris`: the link a registration just carried. One nobody can name is missing; nothing here throws.
 */
export async function namesOutsideLibrary(db: Db, tokenIds: number[], metadataUris: Map<number, string> = new Map()): Promise<Map<number, string>> {
  const names = new Map<number, string>();
  const missing = () => tokenIds.filter((id) => !names.has(id));
  if (!tokenIds.length) return names;

  const uris = [...metadataUris.values()];
  const drafts = await nftDrafts(db)
    .find({ network: TEZOS_CONTRACTS.network, $or: [{ "onchain.tokenId": { $in: tokenIds } }, { "mint.metadataUri": { $in: uris } }] })
    .toArray()
    .catch(() => []);
  for (const draft of drafts) {
    const name = nameOf(draft.title) ?? nameOf(draft.mint?.name);
    const id = draft.onchain?.contract === TEZOS_CONTRACTS.collection ? draft.onchain.tokenId : [...metadataUris].find(([, uri]) => uri === draft.mint?.metadataUri)?.[0];
    if (name && id !== undefined && tokenIds.includes(id)) names.set(id, name);
  }

  if (missing().length) {
    const facts = await tzktTokenFacts(TEZOS_CONTRACTS.collection, missing().map(String)).catch(() => new Map());
    for (const id of missing()) {
      const name = nameOf(facts.get(String(id))?.name);
      if (name) names.set(id, name);
    }
  }
  await Promise.all(
    missing().map(async (id) => {
      const uri = metadataUris.get(id);
      const name = uri ? await pinnedName(uri) : null;
      if (name) names.set(id, name);
    })
  );
  return names;
}

/** Each artwork's title in a list, by token id: the library's (`docs`), else its name elsewhere, else its number. */
export async function artworkTitles(db: Db, tokenIds: number[], docs: Map<number, { title?: unknown }>): Promise<Map<number, string>> {
  const names = await namesOutsideLibrary(db, tokenIds.filter((id) => !libraryTitle(docs.get(id))));
  return new Map(tokenIds.map((id) => [id, libraryTitle(docs.get(id)) ?? names.get(id) ?? unnamedArtwork(id)]));
}
