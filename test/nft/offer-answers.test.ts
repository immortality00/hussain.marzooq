import { describe, expect, test } from "vitest";
import { acceptCalls, OFFERS_PER_ANSWER, ownShare, planAccepts, totalText, wayToAccept, type ChosenOffer } from "@/lib/nft/offer-answers";
import { objktOffer, siteOffer, type OfferCurrency } from "@/lib/nft/market-offers";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import type { OfferedArtwork } from "@/lib/server/nft-offers";

// Which copy each accepted offer takes, before the wallet opens: one approval, so one that can't go through would undo
// them all (NFT3i Gate 2).

const ADMIN = "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP";
const HOLDER = "tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb";
const MAKER = "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq";
const NOW = new Date("2026-12-24T12:00:00Z");
const offer = (id: number, tez: number, over = {}) => ({ id, maker: MAKER, amountMutez: tez * 1_000_000, expiry: "2027-01-01T00:00:00Z", ...over });
const artwork = (over: Partial<OfferedArtwork> = {}) => ({ tokenId: 4, title: "Muse", held: 2, owned: 0, royalty: 1000, ...over }) as OfferedArtwork;
const on = (art: OfferedArtwork, ...offers: ReturnType<typeof offer>[]): ChosenOffer[] => offers.map((entry) => ({ artwork: art, offer: siteOffer(entry, art.royalty) }));
/** One made on objkt: 10% royalty, 5% for objkt. */
const onObjkt = (art: OfferedArtwork, id: number, tez: number, currency: OfferCurrency = "oXTZ", maker = MAKER): ChosenOffer => ({
  artwork: art,
  offer: objktOffer({ id, maker, amountMutez: tez * 1_000_000, currency, expiry: null, royalty: 1000, fee: 500 }),
});
const plan = (chosen: ChosenOffer[], me: string | null = ADMIN) => planAccepts(chosen, me, ADMIN, NOW);

describe("accepting several offers", () => {
  test("the collection's copies go first, to the highest offers, then the wallet's own", () => {
    const result = plan(on(artwork({ held: 1, owned: 1 }), offer(1, 3), offer(2, 8)));
    expect(result).toMatchObject({ ok: true, signer: ADMIN });
    if (!result.ok) return;
    expect(result.accepts.map((entry) => [entry.offer.id, entry.way])).toEqual([[2, "held"], [1, "own"]]);
    expect(acceptCalls(result.accepts, ADMIN).map((call) => call.entrypoint)).toEqual(["accept_held", "update_operators", "accept", "update_operators"]);
    expect(ownShare(result.accepts)).toEqual({ received: "2.7 tez", royalty: "0.3 tez", fee: null });
  });

  test("an open edition still creating copies takes any number", () => {
    expect(plan(on(artwork({ held: null }), offer(1, 1), offer(2, 2), offer(3, 3)))).toMatchObject({ ok: true });
  });

  test("a holder's own copies are signed by that wallet; both kinds need the admin to be the holder", () => {
    expect(plan(on(artwork({ held: 0, owned: 1 }), offer(1, 3)), HOLDER)).toMatchObject({ ok: true, signer: HOLDER });
    const both = [...on(artwork({ held: 0, owned: 1 }), offer(1, 3)), ...on(artwork({ tokenId: 5, title: "Dune" }), offer(2, 4))];
    expect(plan(both, HOLDER)).toEqual({ ok: false, error: "Some of these take the collection's copies and some your own: accept them separately." });
    expect(plan(both, ADMIN)).toMatchObject({ ok: true, signer: ADMIN });
  });

  test("refused in words: too few copies, no copy here, no royalty recorded, expired, too many", () => {
    const error = (chosen: ChosenOffer[], me?: string) => {
      const result = plan(chosen, me);
      return result.ok ? null : result.error;
    };
    expect(error(on(artwork({ held: 1 }), offer(1, 3), offer(2, 4)))).toBe("“Muse” has 1 copy left for 2 offers.");
    expect(error(on(artwork({ held: 2 }), offer(1, 3), offer(2, 4), offer(3, 5)))).toBe("“Muse” has 2 copies left for 3 offers.");
    expect(error(on(artwork({ held: 0 }), offer(1, 3)))).toBe("Only a collector holding “Muse” can accept an offer on it.");
    expect(error(on(artwork({ held: 0, owned: 1, royalty: null }), offer(1, 3)))).toBe("Only a collector holding “Muse” can accept an offer on it.");
    expect(error(on(artwork(), offer(1, 3, { expiry: "2026-12-24T11:59:59Z" })))).toBe("The 3 tez offer on “Muse” has expired: it can only be returned.");
    expect(error(on(artwork({ held: null }), ...Array.from({ length: OFFERS_PER_ANSWER + 1 }, (_, id) => offer(id, 1))))).toBe(`Accept up to ${OFFERS_PER_ANSWER} offers at a time.`);
  });

  test("an offer made on objkt takes only a copy the wallet holds, never one the collection does", () => {
    const { objktMarketplace, collection } = TEZOS_CONTRACTS;
    expect(plan([onObjkt(artwork({ held: 2, owned: 0 }), 119, 5)])).toEqual({ ok: false, error: "Only a wallet holding “Muse” can accept an offer made on objkt." });
    const result = plan([onObjkt(artwork({ held: 2, owned: 1, royalty: null }), 119, 5)], HOLDER);
    expect(result).toMatchObject({ ok: true, signer: HOLDER });
    if (!result.ok) return;
    expect(ownShare(result.accepts)).toEqual({ received: "4.25 oXTZ", royalty: "0.5 oXTZ", fee: "0.25 oXTZ" });
    const operator = { owner: HOLDER, operator: objktMarketplace, token_id: "4" };
    expect(acceptCalls(result.accepts, HOLDER)).toEqual([
      { contract: collection, entrypoint: "update_operators", args: [{ add_operator: operator }] },
      { contract: objktMarketplace, entrypoint: "fulfill_offer", args: { offer_id: "119", token_id: "4", condition_extra: null } },
      { contract: collection, entrypoint: "update_operators", args: [{ remove_operator: operator }] },
    ]);
  });

  test("both kinds together: the collection's copy for his own contract's, the wallet's for objkt's; one number on both is two offers", () => {
    const art = artwork({ held: 1, owned: 1 });
    const result = plan([...on(art, offer(119, 3)), onObjkt(art, 119, 8, "XTZ")]);
    expect(result).toMatchObject({ ok: true, signer: ADMIN });
    if (!result.ok) return;
    expect(result.accepts.map((entry) => [entry.offer.key, entry.way])).toEqual([["objkt:119", "own"], ["site:119", "held"]]);
    expect(totalText(result.accepts.map(({ offer }) => ({ mutez: offer.amountMutez, currency: offer.currency })))).toBe("11 tez");
    expect(totalText([{ mutez: 3_000_000, currency: "XTZ" }, { mutez: 2_500_000, currency: "oXTZ" }])).toBe("3 tez and 2.5 oXTZ");
    expect(plan([onObjkt(art, 1, 8), onObjkt(art, 2, 9)])).toEqual({ ok: false, error: "“Muse” has 1 copy left for 2 offers." });
  });

  test("a wallet never accepts its own offer for its own copy", () => {
    expect(wayToAccept(on(artwork({ held: 0, owned: 1 }), offer(1, 3, { maker: HOLDER }))[0]!, HOLDER, ADMIN, NOW)).toBeNull();
    expect(wayToAccept(on(artwork({ held: 0, owned: 1 }), offer(1, 3))[0]!, HOLDER, ADMIN, NOW)).toBe("own");
    expect(wayToAccept(on(artwork(), offer(1, 3))[0]!, null, ADMIN, NOW)).toBe("held");
  });
});
