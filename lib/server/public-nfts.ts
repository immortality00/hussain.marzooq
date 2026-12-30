import { getDb } from "@/lib/server/db";
import { sanitizeAppearances, type Appearance } from "@/app/api/_lib/media";
import { buildFallback } from "@/lib/server/public-read";
import { publicMediaFilter } from "@/lib/media-schedule";
import { mediaPeopleOf, type MediaPerson } from "@/lib/linked-people";
import { publicProfileSlugs } from "@/lib/server/public-profile-links";
import { publicNftToken, type PublicNftToken } from "@/lib/server/public-nft-token";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { nftFieldsFromChain, storedChainState } from "@/lib/nft/token-state";
import { workNameOf, workPath } from "@/lib/media-address";
import { FOLDER_MIME } from "@/lib/nft/mint-fields";
import { isFolderCid, playUrl } from "@/lib/nft/play-address";
import type { Db, Document } from "mongodb";

export type PublicNftItem = {
  id: string;
  title: string;
  description: string | null;
  location: string | null;
  event: string | null;
  year: number | null;
  tags: string[];
  people: MediaPerson[];
  categories: string[];
  appearances: Appearance[];
  mediaUrl: string | null;
  mediaType: "image" | "video";
  nft: {
    price: number | null;
    currency: "ETH" | "SOL" | "XTZ" | "BTC";
    editionType: "1/1" | "limited" | "open";
    editionsTotal: number | null;
    editionsRemaining: number | null;
    openUntil: string | null;
    status: "available" | "sold" | "coming-soon";
    marketplaceUrl: string | null;
  };
  /** Minted from this site: its token on the chain. Null for an NFT available elsewhere. */
  token: PublicNftToken | null;
  /** The artwork's own address on the NFT page (DL1). */
  href: string;
  /** An interactive artwork's own page, which plays over its cover (`mediaUrl`). */
  play: string | null;
};

/**
 * An artwork minted here, as its chain facts say it is now: a listing that has started, ended or been paused
 * (one listing, or all sales) shows as such at render time, with no new read of the chain. Null for any other NFT
 * (another collection's token included), or one whose facts haven't been stored yet (its stored fields are used).
 */
function chainFieldsNow(doc: Document, now: Date) {
  const nft = doc.nft && typeof doc.nft === "object" ? (doc.nft as Record<string, unknown>) : {};
  const onchain = nft.onchain && typeof nft.onchain === "object" ? (nft.onchain as Record<string, unknown>) : {};
  const chain = nft.chain && typeof nft.chain === "object" ? (nft.chain as Record<string, unknown>) : {};
  if (onchain.contract !== TEZOS_CONTRACTS.collection) return null;
  const state = storedChainState(onchain.tokenId, chain.facts, chain.readAt);
  return state ? { chain: state, now, ...nftFieldsFromChain(state, now) } : null;
}

/** Minted here from a page and its cover; one minted elsewhere shows as the picture it was given. */
function playOf(doc: Document): string | null {
  const original = doc.mint?.files?.artifact;
  return original?.mimeType === FOLDER_MIME && isFolderCid(original.cid) ? playUrl(original.cid) : null;
}

function normalizeStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((x): x is string => typeof x === "string") : [];
}

/** The NFTs the NFT page lists (DL1 reads an artwork's own page by the same rule). */
export function publicNftFilter() {
  return {
    categories: "nft",
    ...publicMediaFilter(),
    nft: { $type: "object" },
    // A retired artwork can never be sold: the site stops showing it.
    "nft.chain.retired": { $ne: true },
  };
}

async function getPublicNftsImpl(): Promise<PublicNftItem[]> {
  const db = await getDb();

  const docs = await db.collection("media").find(publicNftFilter()).sort({ createdAt: -1 }).toArray();
  return toPublicNftItems(db, docs);
}

export async function toPublicNftItems(db: Db, docs: Document[]): Promise<PublicNftItem[]> {
  const profileSlugs = await publicProfileSlugs(db, docs);
  const now = new Date();

  return docs
    .map((d) => ({ d, live: chainFieldsNow(d, now) }))
    .map(({ d, live }) => ({
      id: String(d._id),
      title: typeof d.title === "string" ? d.title : "",
      description: typeof d.description === "string" ? d.description : null,
      location: typeof d.location === "string" ? d.location : null,
      event: typeof d.event === "string" ? d.event : null,
      year: typeof d.year === "number" ? d.year : null,
      tags: normalizeStringArray(d.tags),
      people: mediaPeopleOf(d, profileSlugs),
      categories: normalizeStringArray(d.categories),
      appearances: sanitizeAppearances(d.appearances),
      mediaUrl: typeof d.secureUrl === "string" ? d.secureUrl : null,
      mediaType: d.type === "video" ? "video" : "image",
      token: publicNftToken(d, live),
      href: workPath("nft", workNameOf(d)),
      play: playOf(d),
      nft:
        d.nft &&
        typeof d.nft === "object" &&
        typeof d.nft.editionType === "string" &&
        typeof d.nft.status === "string"
          ? {
              price: live ? live.price : typeof d.nft.price === "number" ? d.nft.price : null,
              currency:
                d.nft.currency === "SOL" || d.nft.currency === "XTZ" || d.nft.currency === "BTC"
                  ? d.nft.currency
                  : "ETH",
              editionType:
                d.nft.editionType === "limited" || d.nft.editionType === "open"
                  ? d.nft.editionType
                  : "1/1",
              editionsTotal: live ? live.editionsTotal : typeof d.nft.editionsTotal === "number" ? d.nft.editionsTotal : null,
              editionsRemaining: live
                ? live.editionsRemaining
                : typeof d.nft.editionsRemaining === "number"
                  ? d.nft.editionsRemaining
                  : null,
              openUntil: live ? live.openUntil : typeof d.nft.openUntil === "string" ? d.nft.openUntil : null,
              status: live
                ? live.status
                : d.nft.status === "sold" || d.nft.status === "coming-soon"
                  ? d.nft.status
                  : "available",
              marketplaceUrl:
                typeof d.nft.marketplaceUrl === "string" ? d.nft.marketplaceUrl : null,
            }
          : null,
    }))
    .filter((item): item is PublicNftItem => !!item.nft);
}

export async function getPublicNfts(): Promise<PublicNftItem[]> {
  try {
    return await getPublicNftsImpl();
  } catch (error) {
    return buildFallback(error, []);
  }
}