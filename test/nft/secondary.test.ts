import { describe, expect, test } from "vitest";
import { withListings, type ArtworkActivity } from "@/components/nft/collect/useArtworkActivity";
import { inSecondary, SECONDARY_LABEL } from "@/components/nft/lib";
import type { PublicNftItem } from "@/lib/server/public-nfts";

// Once the artist's own sale is over and collectors list copies, the artwork says so (NFT3h Gate 2): "Sold" or
// "Ended", then "Available in secondary"; its window shows the listings as it just read them.

const listing = { seller: "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq", priceMutez: 7_000_000, editions: 2, marketplace: "objktcom", ask: 291 };
const item = { id: "64b0000000000000000c0115", token: { resale: null } } as unknown as PublicNftItem;

describe("Available in secondary", () => {
  test("only under Sold or Ended, and only while something is listed", () => {
    expect(SECONDARY_LABEL).toBe("Available in secondary");
    expect(inSecondary("sold", true)).toBe(true);
    expect(inSecondary("ended", true)).toBe(true);
    expect(inSecondary("sold", false)).toBe(false);
    // The artist's own listing comes first: while it can be bought, the badge says Available.
    expect(inSecondary("available", true)).toBe(false);
    expect(inSecondary("paused", true)).toBe(false);
  });

  test("the window's listings stand in for the page's last sync; until they're read, the page's stay", () => {
    const activity = (over: Partial<ArtworkActivity>): ArtworkActivity => ({ history: { state: "reading" }, resale: [], offers: [], offersRoyalty: null, marketOffers: [], live: true, ...over });
    const read = activity({ resale: [listing, { ...listing, priceMutez: 5_000_000, editions: 1 }] });
    expect(withListings(item, read).token?.resale).toMatchObject({ lowestMutez: 5_000_000, listings: 2, editions: 3 });
    expect(withListings(item, read).token?.resale?.offers.map((offer) => offer.priceMutez)).toEqual([5_000_000, 7_000_000]);
    expect(withListings(item, activity({})).token?.resale).toBeNull();
    for (const kept of [activity({ resale: [listing], live: false }), null]) expect(withListings(item, kept)).toBe(item);
  });
});
