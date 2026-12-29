import SmartImage from "@/components/shared/SmartImage";
import { mutezToTez } from "@/lib/nft/mint-fields";
import { isExpired } from "@/lib/nft/offers";
import { localDateTime } from "@/lib/nft/time-left";
import { TOKEN_STATUS_LABEL } from "@/lib/nft/token-state";
import { cn } from "@/lib/utils";
import type { OfferedArtwork } from "@/lib/server/nft-offers";

/** The artwork's picture; flat when it has none. */
export function OfferPicture({ artwork, sizes, className }: { artwork: OfferedArtwork; sizes: string; className?: string }) {
  return (
    <span className={cn("relative block shrink-0 overflow-hidden bg-muted", className)}>
      {artwork.image ? <SmartImage src={artwork.image} alt="" fill sizes={sizes} className="object-cover" /> : null}
    </span>
  );
}

/** "until 5 Jan 2027, 14:00", "expired …", or "no end" for one made on objkt without any. */
export const untilText = (offer: { expiry: string | null }, now: Date) =>
  offer.expiry ? `${isExpired(offer, now) ? "expired" : "until"} ${localDateTime(offer.expiry)}` : "no end";

export const editionType = ({ cap }: OfferedArtwork) => (cap === 1 ? "Unique edition" : cap === null ? "Open edition" : "Limited edition");

/** How much of it is collected; closed when no copy is left to hand over though not all were collected. */
export function editionCount({ cap, sold, held }: OfferedArtwork): string {
  if (held === 0 && (cap === null || sold < cap)) return `closed, ${sold} collected`;
  if (cap === 1) return sold ? "collected" : "not collected yet";
  return cap === null ? `${sold} collected` : `${sold} of ${cap} collected`;
}

/** Its listing price, or why it has none: "Not listed", "Paused", "Sold out", "Ended". */
export const listingText = ({ priceMutez, status }: OfferedArtwork) =>
  priceMutez !== null ? `${mutezToTez(priceMutez)} tez` : status === "not-listed" ? "Not listed" : TOKEN_STATUS_LABEL[status];
