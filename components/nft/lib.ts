import type { PublicNftItem } from "@/lib/server/public-nfts";
import { absoluteUrl } from "@/lib/seo/site-url";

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

export type NftAction = { kind: "buy"; href: string } | { kind: "inquire"; href: string };

/**
 * The card's and the window's one action. An NFT available elsewhere is bought on its marketplace; one minted
 * here is never sent to a marketplace for its first sale (collecting on the site comes with NFT3c), so it asks.
 */
export function nftAction(item: PublicNftItem): NftAction {
  if (!item.token && item.nft.marketplaceUrl && displayStatus(item) !== "sold") {
    return { kind: "buy", href: item.nft.marketplaceUrl };
  }
  return { kind: "inquire", href: buildInquiryHref(item) };
}

export function editionLabel(item: PublicNftItem) {
  if (item.nft.editionType === "1/1") return "Unique edition";
  if (item.nft.editionType === "limited") return "Limited edition";
  return "Open edition";
}

export function editionSubline(item: PublicNftItem) {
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
  const priceText =
    item.nft.price === null
      ? "Price on request"
      : item.token?.free
        ? "Free"
        : `${item.nft.price} ${item.nft.currency}`;

  const editionText =
    item.nft.editionType === "open"
      ? editionSubline(item)
      : item.nft.editionType === "1/1"
        ? "Unique edition • 1/1 left"
        : `Limited edition • ${item.nft.editionsRemaining}/${item.nft.editionsTotal} left`;

  return [
    "NFT inquiry",
    `NFT title: ${item.title}`,
    `NFT link: ${getNftPublicHref(item)}`,
    `Price: ${priceText}`,
    `Edition: ${editionText}`,
    `Status: ${statusLabel(displayStatus(item))}`,
  ].join("\n");
}

export function buildInquiryHref(item: PublicNftItem) {
  return `/contact?service=${encodeURIComponent("NFT Inquiry")}&category=${encodeURIComponent(
    "nft"
  )}&context=${encodeURIComponent(buildInquiryContext(item))}`;
}