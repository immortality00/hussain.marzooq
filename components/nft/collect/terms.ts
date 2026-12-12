import type { PublicNftItem } from "@/lib/server/public-nfts";
import { purchaseTerms, type PurchaseTerms } from "@/lib/nft/purchase";

/**
 * What the artwork offers at `now`, from the chain facts the page has; null when it isn't sold on this site.
 * `bought`: the copies the collector's wallet has bought of it, when known (boughtIn), for its limit per wallet.
 */
export function itemTerms(item: PublicNftItem, now: number, bought: number | null = null): PurchaseTerms | null {
  const token = item.token;
  if (!token?.collectHere || !token.facts) return null;
  return purchaseTerms(
    { tokenId: token.tokenId, ...token.facts, readAt: token.readAt ?? new Date(0).toISOString() },
    new Date(now),
    bought
  );
}

/**
 * The copies a wallet has bought of this artwork, from its counts by token id (the holdings, listing and cart
 * reads); null when the counts aren't known (no wallet, or not read yet).
 */
export function boughtIn(counts: Record<string, number> | null | undefined, item: PublicNftItem): number | null {
  const tokenId = item.token?.tokenId;
  return !counts || tokenId === undefined ? null : (counts[String(tokenId)] ?? 0);
}

/** The newer of two copies of an artwork, by when their chain facts were read. */
export function newerItem(a: PublicNftItem, b: PublicNftItem): PublicNftItem {
  const at = (item: PublicNftItem) => Date.parse(item.token?.readAt ?? "") || 0;
  return at(b) > at(a) ? b : a;
}
