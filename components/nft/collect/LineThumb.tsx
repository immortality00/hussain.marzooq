import SmartImage from "@/components/shared/SmartImage";
import type { PublicNftItem } from "@/lib/server/public-nfts";

/** An artwork's picture at the start of a line in the cart or a purchase pop-up (flat when it has none). */
export function LineThumb({ item }: { item: PublicNftItem | null }) {
  return (
    <div className="relative size-14 shrink-0 overflow-hidden rounded-xl bg-muted">
      {item?.mediaUrl && item.mediaType === "image" ? <SmartImage src={item.mediaUrl} alt="" fill sizes="56px" className="object-cover" /> : null}
    </div>
  );
}
