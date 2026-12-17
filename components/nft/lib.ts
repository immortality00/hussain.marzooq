import type { PublicNftItem } from "@/lib/server/public-nfts";
import { absoluteUrl } from "@/lib/seo/site-url";
import { FREE_MUTEZ } from "@/lib/nft/mint-fields";
import { priceText } from "@/lib/nft/purchase";

export function formatStableDateTime(value: string | null) {
  if (!value) return null;

  const raw = value.trim();
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (match) {
    const [, year, month, day, hours, minutes] = match;
    return `${day}-${month}-${year} ${hours}:${minutes}`;
  }

  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;

  const year = String(d.getFullYear());
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const hours = String(d.getHours()).padStart(2, "0");
  const minutes = String(d.getMinutes()).padStart(2, "0");

  return `${day}-${month}-${year} ${hours}:${minutes}`;
}

export function hasOpenEditionEndedByDate(item: PublicNftItem) {
  if (item.nft.editionType !== "open" || !item.nft.openUntil) return false;
  const end = new Date(item.nft.openUntil).getTime();
  return !Number.isNaN(end) && end <= Date.now();
}

export type ShownStatus = PublicNftItem["nft"]["status"] | "paused" | "ended";

/**
 * What the badge says. An artwork minted here follows its chain state: a paused listing reads Paused, and an
 * edition that ended before selling out (closed, or past its end) reads Ended. An open edition has no cap, so it never
 * sells out: closed, it has ended.
 */
export function displayStatus(item: PublicNftItem): ShownStatus {
  if (item.token?.state === "paused") return "paused";
  if (item.token?.state === "ended") return "ended";
  if (item.nft.status === "sold" && item.nft.editionType === "open") return "ended";
  return item.nft.status;
}

export function statusLabel(status: ShownStatus) {
  if (status === "sold") return "Sold";
  if (status === "ended") return "Ended";
  if (status === "coming-soon") return "Coming soon";
  if (status === "paused") return "Paused";
  return "Available";
}

/** The status tab an artwork falls under: a paused one isn't for sale now, like one coming soon; an ended one is Sold. */
export const statusGroup = (status: ShownStatus) => (status === "paused" ? "coming-soon" : status === "ended" ? "sold" : status);

/** Shown on the card as a stamp across the artwork, in place of its badge. */
export const isStamped = (status: ShownStatus) => status === "sold" || status === "ended";

/** Said under Sold or Ended while collectors list copies of it (Hussain, NFT3h Gate 2). */
export const SECONDARY_LABEL = "Available in secondary";

/** Its own sale is over (sold out, or an open edition ended) and collectors list copies of it. */
export const inSecondary = (status: ShownStatus, listed: boolean) => isStamped(status) && listed;

export type NftAction =
  | { kind: "buy"; href: string }
  | { kind: "inquire"; href: string }
  | { kind: "collect"; free: boolean };

/** A minted artwork's listing price is a free artwork's 1 mutez. */
export const isFreePrice = (item: PublicNftItem) => item.token?.priceMutez !== null && (item.token?.priceMutez ?? 0) <= FREE_MUTEZ;

/**
 * The card's one action. An NFT available elsewhere is bought on its marketplace. One minted here is never
 * sent to a marketplace for its first sale: where buying is open on this site, it's bought in its window
 * (Collect for a free one); anywhere else it asks.
 */
export function nftAction(item: PublicNftItem): NftAction {
  if (item.token) {
    if (item.token.collectHere && displayStatus(item) === "available") return { kind: "collect", free: isFreePrice(item) };
    return { kind: "inquire", href: buildInquiryHref(item) };
  }
  if (item.nft.marketplaceUrl && displayStatus(item) !== "sold") {
    return { kind: "buy", href: item.nft.marketplaceUrl };
  }
  return { kind: "inquire", href: buildInquiryHref(item) };
}

/**
 * When an open edition closes: for one minted here, the earlier of its listing's end and its edition's (the chain
 * facts the page rendered with); for one sold elsewhere, its own date. Null for any other edition, or with no end.
 */
export function openEditionEnd(item: PublicNftItem): string | null {
  if (item.nft.editionType !== "open") return null;
  const facts = item.token?.facts;
  if (!facts) return item.nft.openUntil;
  const ends = [facts.sale?.end, facts.edition?.mintEnd].filter((end): end is string => typeof end === "string" && !Number.isNaN(Date.parse(end)));
  return ends.sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null;
}

export function editionLabel(item: PublicNftItem) {
  if (item.nft.editionType === "1/1") return "Unique edition";
  if (item.nft.editionType === "limited") return "Limited edition";
  return "Open edition";
}

/** Copies collected so far of an artwork minted here (sold, from its chain facts); null for any other NFT. */
export function collectedCount(item: PublicNftItem): number | null {
  const sold = item.token?.facts?.edition?.sold;
  return typeof sold === "number" ? sold : null;
}

export function editionSubline(item: PublicNftItem) {
  const collected = collectedCount(item);
  if (collected !== null) {
    const cap = item.token?.facts?.edition?.cap ?? null;
    if (item.nft.editionType === "1/1") return collected >= 1 ? "Collected" : "1/1";
    return cap !== null ? `${collected} of ${cap} collected` : `${collected} collected`;
  }

  if (item.nft.editionType === "1/1") return "1/1 left";

  if (item.nft.editionType === "limited") {
    const remaining = item.nft.editionsRemaining ?? 0;
    const total = item.nft.editionsTotal ?? 0;
    return `${remaining}/${total} left`;
  }

  if (item.nft.status === "sold") {
    return "Unavailable, open edition ended";
  }

  if (hasOpenEditionEndedByDate(item)) {
    return "Unavailable, open edition ended";
  }

  const formatted = formatStableDateTime(item.nft.openUntil);
  if (formatted) {
    return `Available until ${formatted}`;
  }

  return "Unavailable, open edition ended";
}

export function getNftPublicHref(item: PublicNftItem) {
  return absoluteUrl(`/nft#nft-${item.id}`);
}

export function buildInquiryContext(item: PublicNftItem) {
  // The same rule as the price line on the card (NftPrice): a free artwork is Free, never its 1-mutez price.
  const price = item.token
    ? item.token.priceMutez === null
      ? "Not on sale"
      : priceText(item.token.priceMutez)
    : item.nft.price === null
      ? "Price on request"
      : `${item.nft.price} ${item.nft.currency}`;

  const editionText =
    collectedCount(item) !== null
      ? `${editionLabel(item)} • ${editionSubline(item)}`
      : item.nft.editionType === "open"
        ? editionSubline(item)
        : item.nft.editionType === "1/1"
          ? "Unique edition • 1/1 left"
          : `Limited edition • ${item.nft.editionsRemaining}/${item.nft.editionsTotal} left`;

  return [
    "NFT inquiry",
    `NFT title: ${item.title}`,
    `NFT link: ${getNftPublicHref(item)}`,
    `Price: ${price}`,
    `Edition: ${editionText}`,
    `Status: ${statusLabel(displayStatus(item))}`,
  ].join("\n");
}

export function buildInquiryHref(item: PublicNftItem) {
  return `/contact?service=${encodeURIComponent("NFT Inquiry")}&category=${encodeURIComponent(
    "nft"
  )}&context=${encodeURIComponent(buildInquiryContext(item))}`;
}