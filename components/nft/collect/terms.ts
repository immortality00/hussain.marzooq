import type { PublicNftItem } from "@/lib/server/public-nfts";
import { purchaseTerms, type PurchaseTerms } from "@/lib/nft/purchase";

/** What the artwork offers at `now`, from the chain facts the page has; null when it isn't sold on this site. */
export function itemTerms(item: PublicNftItem, now: number): PurchaseTerms | null {
  const token = item.token;
  if (!token?.collectHere || !token.facts) return null;
  return purchaseTerms(
    { tokenId: token.tokenId, ...token.facts, readAt: token.readAt ?? new Date(0).toISOString() },
    new Date(now)
  );
}

/** The newer of two copies of an artwork, by when their chain facts were read. */
export function newerItem(a: PublicNftItem, b: PublicNftItem): PublicNftItem {
  const at = (item: PublicNftItem) => Date.parse(item.token?.readAt ?? "") || 0;
  return at(b) > at(a) ? b : a;
}
