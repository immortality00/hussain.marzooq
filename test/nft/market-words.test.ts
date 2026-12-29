import { describe, expect, test } from "vitest";
import { marketSalesMessage, tellMarketOffer, type MarketOfferNews, type MarketSale } from "@/lib/nft/alert-words/market";
import { moreOffersMessage } from "@/lib/nft/watch-alerts";

// Every word of the alerts about objkt (NFT3k), pinned: Hussain is shown exactly these.

const MAKER = "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq";
const ADMIN = "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP";
const names = new Map([[ADMIN, "your admin wallet"]]);
const offer = (over: Partial<MarketOfferNews> = {}) =>
  tellMarketOffer({ id: 119, tokenId: 4, title: "Muse", maker: MAKER, amountMutez: 5_000_000, currency: "oXTZ", expiry: null, mine: 0, ...over }, names);
const sale = (over: Partial<MarketSale> = {}): MarketSale => ({
  type: "offer_accept",
  priceMutez: 5_000_000,
  wrapped: true,
  amount: 1,
  from: MAKER,
  to: "tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb",
  timestamp: "2026-12-29T10:00:00Z",
  hash: "opSale",
  marketplace: "objktcom",
  tokenId: "4",
  title: "Muse",
  royalty: { tezMutez: 0, wrappedMutez: 500_000 },
  ...over,
});

describe("an offer made on objkt", () => {
  test("who can accept it, and until when", () => {
    expect(offer()).toEqual({
      title: "New offer on objkt: 5 oXTZ for “Muse”",
      text: "From tz1cmeU…RgLWq. Only a collector who holds a copy can accept it, on your site or on objkt. You get your royalty if one does.",
      line: "5 oXTZ for “Muse” from tz1cmeU…RgLWq.",
    });
    expect(offer({ mine: 1, currency: "XTZ", expiry: "2027-01-05T10:00:00Z" })).toMatchObject({
      title: "New offer on objkt: 5 XTZ for “Muse”",
      text: "From tz1cmeU…RgLWq. Your admin wallet holds a copy: accept it in Collections → Offers before 5 Jan 2027, 14:00 Dubai time, or leave it.",
    });
    expect(offer({ tokenId: null, title: null })).toMatchObject({
      title: "New offer on objkt: 5 oXTZ for any of your artworks",
      text: "From tz1cmeU…RgLWq. Whoever holds a copy of any artwork in your collection can accept it on objkt. It doesn't show on your site.",
    });
  });

  test("a flood of them in one message", () => {
    expect(moreOffersMessage([offer().line, offer({ currency: "XTZ" }).line], "on objkt")).toMatchObject({
      title: "2 more offers on objkt",
      body: "5 oXTZ for “Muse” from tz1cmeU…RgLWq. 5 XTZ for “Muse” from tz1cmeU…RgLWq. See them in Collections → Offers.",
    });
  });
});

describe("a sale between collectors", () => {
  test("who sold it to whom, for what, and where the royalty is", () => {
    const message = marketSalesMessage([sale()], names, "/admin/media/list");
    expect(message.title).toBe("“Muse” sold on objkt for 5 oXTZ");
    expect(message.body).toBe("tz1cmeU…RgLWq sold it to tz1cFy3…KkJwb. Your royalty of 0.5 oXTZ is in your payout contract.");
    expect(message.lines.at(-1)).toContain("Dubai time");
    const inTez = marketSalesMessage([sale({ wrapped: undefined, from: ADMIN, amount: 2, marketplace: "teia", royalty: { tezMutez: 500_000, wrappedMutez: 0 } })], names, "/x");
    expect(inTez).toMatchObject({
      title: "2 copies of “Muse” sold on Teia for 5 XTZ",
      body: "Your admin wallet sold it to tz1cFy3…KkJwb. Your royalty of 0.5 XTZ is in your payout wallet.",
    });
  });

  test("the royalty only as the chain shows it: none, or not known yet", () => {
    expect(marketSalesMessage([sale({ royalty: { tezMutez: 0, wrappedMutez: 0 } })], names, "/x").body).toMatch(/It paid you no royalty\.$/);
    expect(marketSalesMessage([sale({ royalty: null })], names, "/x").body).toBe("tz1cmeU…RgLWq sold it to tz1cFy3…KkJwb.");
  });

  test("several in one message, one operation's royalty counted once", () => {
    const message = marketSalesMessage([sale(), sale({ tokenId: "5", title: "Dune", priceMutez: 3_000_000 }), sale({ hash: "opTez", wrapped: undefined, royalty: { tezMutez: 100_000, wrappedMutez: 0 } })], names, "/x");
    expect(message.title).toBe("3 sales on objkt");
    expect(message.lines).toEqual([
      "tz1cmeU…RgLWq sold “Muse” to tz1cFy3…KkJwb for 5 oXTZ.",
      "tz1cmeU…RgLWq sold “Dune” to tz1cFy3…KkJwb for 3 oXTZ.",
      "tz1cmeU…RgLWq sold “Muse” to tz1cFy3…KkJwb for 5 XTZ.",
      "Your royalty of 0.1 XTZ is in your payout wallet, and 0.5 oXTZ is in your payout contract.",
      expect.stringContaining("Dubai time"),
    ]);
  });

  test("never a contract's word", () => {
    const words = [offer(), offer({ mine: 1 }), offer({ tokenId: null }), marketSalesMessage([sale()], names, "/x")].map((entry) => JSON.stringify(entry)).join(" ");
    expect(words).not.toMatch(/\btez\b|token #|minter|floor|registered|unknown|mutez/i);
  });
});
