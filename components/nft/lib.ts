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

export type ShownStatus = PublicNftItem["nft"]["status"] | "paused";

/** What the badge says. An artwork minted here follows its chain state: a paused listing reads Paused. */
export function displayStatus(item: PublicNftItem): ShownStatus {
  if (item.token?.state === "paused") return "paused";
  return item.nft.status;
}

export function statusLabel(status: ShownStatus) {
  if (status === "sold") return "Sold";
  if (status === "coming-soon") return "Coming soon";
  if (status === "paused") return "Paused";
  return "Available";
}

/** The status tab an artwork falls under: a paused one isn't for sale now, like one coming soon. */
export const statusGroup = (status: ShownStatus) => (status === "paused" ? "coming-soon" : status);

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

export function editionLabel(item: PublicNftItem) {
  if (item.nft.editionType === "1/1") return "Unique edition";
  if (item.nft.editionType === "limited") return "Limited edition";
  return "Open edition";
}

/** Copies minted so far of an artwork minted here, from its chain facts; null for any other NFT. */
export function collectedCount(item: PublicNftItem): number | null {
  const minted = item.token?.facts?.edition?.minted;
  return typeof minted === "number" ? minted : null;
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