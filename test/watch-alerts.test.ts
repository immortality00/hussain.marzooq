import { describe, expect, test } from "vitest";
import {
  buildWatchAlerts,
  decodeHistoryText,
  MAX_SECURITY_ALERTS,
  moreOffersMessage,
  offerAlertKey,
  otherTokens,
  outsideContracts,
  tokenIdOf,
  type ContractEvent,
} from "@/lib/nft/watch-alerts";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { ADMIN, alertContext as context, COLLECTOR, contractEvent as event, GUARDIAN, NEW_WALLET, OUTSIDE } from "./support/contract-events";

// How the contracts' events become alerts: which are serious, what goes together, what is told once, and where each
// opens. The payloads are the ones Shadownet's contracts really emit (read from TzKT on 2026-12-02); the words
// themselves are in test/nft/alert-words.test.ts.

const { collection, sale, payout, offers, wrappedTez } = TEZOS_CONTRACTS;
const NOTE = "This is Shadownet, the test network: its money isn't real.";
const WHEN = "2 Dec 2026, 14:00 Dubai time";

const purchase = (transactionId = 1, over: Record<string, unknown> = {}) =>
  event(sale, "sold", { token_id: "0", quantity: "1", paid: "3000000", buyer: COLLECTOR, recipient: COLLECTOR, commercial: false, ...over }, transactionId);

describe("control events: one alert per operation, always security", () => {
  test("its key, its email with the signer, the time and the operation, and the row it opens", () => {
    const alerts = buildWatchAlerts([event(payout, "payout_vote", { candidate: NEW_WALLET, by_admin: true, approved: false })], context({ 1: "opVote" }));
    expect(alerts.routine).toEqual([]);
    expect(alerts.security).toHaveLength(1);
    const { key, message } = alerts.security[0]!;
    expect(key).toBe("op:opVote");
    expect(message.lines).toEqual([
      message.body,
      `Its full address: ${NEW_WALLET}`,
      `Signed by your admin wallet (tz1YQYn…dEsAP) on ${WHEN}. ${NOTE}`,
    ]);
    expect(message.links).toEqual([{ lead: "The operation on TzKT:", href: "https://shadownet.tzkt.io/opVote" }]);
    expect(message.url).toBe("/admin/nft?chain=tezos&focus=payout");
  });

  test("signed by a wallet that isn't his: its whole address, and that it isn't his", () => {
    const { security } = buildWatchAlerts([event(collection, "minter_removed", sale)], context({ 1: "op" }, COLLECTOR));
    expect(security[0]!.message.lines.at(-1)).toBe(`Signed by ${COLLECTOR}, which isn't one of your wallets, on ${WHEN}. ${NOTE}`);
  });

  test("an operation TzKT didn't name is still alerted, with no link", () => {
    const { security } = buildWatchAlerts([event(sale, "all_paused", true, 99)], context());
    expect(security[0]!.key).toMatch(/^op:event-\d+$/);
    expect(security[0]!.message.links).toEqual([]);
    expect(security[0]!.message.lines.at(-1)).toBe(`${WHEN}. ${NOTE}`);
  });

  test("two different changes in one operation share its alert, each with its own words", () => {
    const { security } = buildWatchAlerts(
      [event(collection, "minter_removed", sale), event(collection, "minter_vote", { by_admin: true, minter: OUTSIDE, approved: false })],
      context()
    );
    expect(security).toHaveLength(1);
    const { message } = security[0]!;
    expect(message.title).toBe("2 changes to your contracts");
    // Too long for a phone: every change by its title, so the second is never lost behind the first.
    expect(message.body).toBe("Your sale contract can't sell any more. Vote for an outside contract. Open this to see what each one means.");
    expect(message.lines[0]).toMatch(/^Your sale contract can't sell any more\. Your admin wallet removed it\./);
    expect(message.lines[1]).toMatch(/^Vote for an outside contract\. Your admin wallet voted/);
  });

  test(`more than ${MAX_SECURITY_ALERTS} operations: the rest share one alert, which opens the Wallets section`, () => {
    const events = Array.from({ length: 8 }, (_, i) => event(sale, "all_paused", i % 2 === 0, 100 + i));
    const { security } = buildWatchAlerts(events, context(Object.fromEntries(events.map((_, i) => [100 + i, `op${i}`]))));
    expect(security).toHaveLength(MAX_SECURITY_ALERTS);
    const { message } = security[4]!;
    expect(message.title).toBe("4 more changes to your contracts");
    expect(message.lines).toHaveLength(5);
    expect(message.links).toHaveLength(4);
    expect(message.url).toBe("/admin/nft?chain=tezos&focus=wallets");
  });
});

describe("what is told once", () => {
  test("a purchase with its rights: the rights it added and the collection's own record of it aren't more alerts", () => {
    const events = [
      event(collection, "commercial_rights_added", { paid: "2000000", holder: COLLECTOR, token_id: "0" }, 11),
      purchase(10, { commercial: true }),
      event(collection, "bought", { seller: sale, buyer: COLLECTOR, token_id: "0", quantity: "1", created: "0", recipient: COLLECTOR, commercial: true, paid: "3000000" }, 12),
    ];
    const alerts = buildWatchAlerts(events, context({ 10: "opBuy", 11: "opBuy", 12: "opBuy" }));
    expect(alerts.security).toEqual([]);
    expect(alerts.routine.map(({ key, message }) => [key, message.title])).toEqual([[`sales:${events[1]!.id}`, "“Muse” sold with rights for 3 XTZ"]]);
  });

  test("an accepted offer is a sale and nothing else, never a sale by an outside contract", () => {
    const alerts = buildWatchAlerts(
      [
        event(collection, "bought", { seller: offers, buyer: offers, token_id: "0", quantity: "1", created: "0", recipient: COLLECTOR, commercial: false, paid: "3000000" }, 73),
        event(offers, "offer_accepted", { offer_id: "2", token_id: "0", maker: COLLECTOR, amount: "3000000", seller: collection, royalty: "0" }, 72),
      ],
      context({ 72: "opHeld", 73: "opHeld" })
    );
    expect(alerts.security).toEqual([]);
    expect(alerts.offers).toEqual([]);
    expect(alerts.routine.map(({ message }) => message.title)).toEqual(["“Muse” sold for 3 XTZ"]);
  });

  test("a sale by an outside contract with the rights is one security alert, not two", () => {
    const alerts = buildWatchAlerts(
      [
        event(collection, "bought", { seller: OUTSIDE, buyer: COLLECTOR, token_id: "2", quantity: "1", created: "0", recipient: COLLECTOR, commercial: true, paid: "4000000" }, 60),
        event(collection, "commercial_rights_added", { paid: "2000000", holder: COLLECTOR, token_id: "2" }, 61),
      ],
      context({ 60: "opOther", 61: "opOther" })
    );
    expect(alerts.routine).toEqual([]);
    expect(alerts.security.map(({ key, message }) => [key, message.title])).toEqual([["op:opOther", "“Dune” sold by an outside contract"]]);
  });

  test("the royalty a mint records for offers is part of the mint; one recorded later is told", () => {
    const mint = event(collection, "registered", { token_id: "2", cap: "1", floor: "1" }, 77);
    const royalty = event(offers, "royalty_set", { token_id: "2", royalty: "1000" }, 78);
    expect(buildWatchAlerts([mint, royalty], context({ 77: "opMint", 78: "opMint" })).routine[0]!.message.title).toBe("“Dune” is minted");
    const later = buildWatchAlerts([mint, royalty], context({ 77: "opMint", 78: "opLater" })).routine[0]!.message;
    expect(later.title).toBe("“Dune”: 2 changes");
  });
});

describe("routine alerts: one message for each kind of news in a check", () => {
  test("one artwork has a message of its own; several share one, each by name", () => {
    const listing = event(sale, "sale_set", { token_id: "0", price: "1000000", start: "2026-12-02T09:00:00Z", end: null, max_per_wallet: "5" });
    const alone = buildWatchAlerts([listing], context()).routine;
    expect(alone.map(({ key, message }) => [key, message.title])).toEqual([[`artwork:${listing.id}`, "“Muse” is on sale for 1 XTZ"]]);

    const { routine } = buildWatchAlerts([listing, event(sale, "sale_removed", "2"), event(collection, "retired", "7")], context());
    expect(routine).toHaveLength(1);
    expect(routine[0]!.message.title).toBe("Changes to 3 artworks");
    expect(routine[0]!.message.lines).toEqual([
      "“Muse” is on sale for 1 XTZ. Collectors can buy it now, up to 5 copies per wallet.",
      "“Dune” is no longer on sale. Nobody can buy it until you put it on sale again.",
      "Artwork #7 is retired. Its copies were destroyed before any was sold, so it can never be sold.",
      `${WHEN}. ${NOTE}`,
    ]);
  });

  test("a sale, an offer that ended and royalties never share a message with an artwork's change", () => {
    const events = [
      event(sale, "sale_removed", "2", 1),
      event(offers, "offer_withdrawn", { offer_id: "1", maker: COLLECTOR, token_id: "2", amount: "3000000" }, 2),
      event(payout, "tokens_forwarded", { token: wrappedTez, token_id: null, amount: "1250000", wallet: GUARDIAN }, 3),
      purchase(4),
    ];
    const { routine, security } = buildWatchAlerts(events, context({ 1: "a", 2: "b", 3: "c", 4: "d" }));
    expect(security).toEqual([]);
    expect(routine.map(({ key, message }) => [key.split(":")[0], message.title])).toEqual([
      ["artwork", "“Dune” is no longer on sale"],
      ["offer_withdrawn", "Offer for “Dune” taken back"],
      ["royalties", "1.25 oXTZ in royalties arrived"],
      ["sales", "“Muse” sold for 3 XTZ"],
    ]);
  });
});

describe("a new offer is its own alert, to answer", () => {
  const made = event(offers, "offer_made", { offer_id: "0", maker: COLLECTOR, token_id: "0", amount: "12000000", expiry: "2026-12-09T10:00:00Z" });

  test("under its own number on this offers contract, opening Collections → Offers", () => {
    const alerts = buildWatchAlerts([made], context({ 1: "opOffer" }));
    expect(alerts.security).toEqual([]);
    expect(alerts.routine).toEqual([]);
    expect(alerts.offers).toHaveLength(1);
    expect(alerts.offers[0]).toMatchObject({
      key: offerAlertKey(0),
      line: "12 XTZ for “Muse” from tz1cmeU…RgLWq, until 9 Dec 2026, 14:00 Dubai time.",
      message: { title: "New offer: 12 XTZ for “Muse”", url: "/admin/nft?chain=tezos&focus=offers", links: [{ href: "https://shadownet.tzkt.io/opOffer" }] },
    });
  });

  test("many in one message: each by its line, then where to answer them", () => {
    const { line } = buildWatchAlerts([made], context()).offers[0]!;
    const message = moreOffersMessage([line, line]);
    expect(message.title).toBe("2 more offers");
    expect(message.lines).toEqual([line, line, "Answer them in Collections → Offers."]);
    expect(message.url).toBe("/admin/nft?chain=tezos&focus=offers");
  });
});

describe("each alert opens the place that shows it", () => {
  const urlOf = (events: ContractEvent[], mediaIds?: Map<string, string>) => {
    const alerts = buildWatchAlerts(events, { ...context({ 1: "op1", 2: "op2" }), mediaIds });
    return [...alerts.security, ...alerts.routine].map(({ message }) => message.url);
  };

  test("a wallet's vote opens that wallet's row; who may sell, the Minters row; all sales, the Sale contract", () => {
    expect(urlOf([event(collection, "admin_vote", { candidate: COLLECTOR, by_admin: false, approved: false })])).toEqual(["/admin/nft?chain=tezos&focus=admin"]);
    expect(urlOf([event(sale, "guardian_objection", true)])).toEqual(["/admin/nft?chain=tezos&focus=guardian"]);
    expect(urlOf([event(collection, "minter_added", sale)])).toEqual(["/admin/nft?chain=tezos&focus=minters"]);
    expect(urlOf([event(collection, "bought", { seller: OUTSIDE, token_id: "0", quantity: "1", paid: "1", recipient: COLLECTOR })])).toEqual([
      "/admin/nft?chain=tezos&focus=minters",
    ]);
    expect(urlOf([event(sale, "all_paused", true)])).toEqual(["/admin/nft?chain=tezos&focus=sale"]);
  });

  test("an event the site doesn't know opens the row of the contract that sent it", () => {
    expect(urlOf([event(payout, "mystery", "1")])).toEqual(["/admin/nft?chain=tezos&focus=payout-contract"]);
  });

  test("one artwork opens its token panel; one the site doesn't have, the Collection contract; several, the NFT list", () => {
    const ids = new Map([["0", "66f1c0ffee0000000000aa01"]]);
    expect(urlOf([event(sale, "sale_removed", "0")], ids)).toEqual(["/admin/media?edit=66f1c0ffee0000000000aa01&step=media"]);
    expect(urlOf([purchase()], ids)).toEqual(["/admin/media?edit=66f1c0ffee0000000000aa01&step=media"]);
    expect(urlOf([event(collection, "retired", "7")], ids)).toEqual(["/admin/nft?chain=tezos&focus=collection"]);
    expect(urlOf([event(sale, "sale_removed", "0", 1), event(sale, "sale_removed", "2", 2)], ids)).toEqual(["/admin/media/list?category=nft"]);
  });
});

describe("reading payloads", () => {
  test("history text is decoded, flattened and cut; anything that isn't hex is empty", () => {
    expect(decodeHistoryText("65786869626974656420617320612074657374")).toBe("exhibited as a test");
    expect(decodeHistoryText(Buffer.from("line one\nline\ttwo").toString("hex"))).toBe("line one line two");
    expect(decodeHistoryText(Buffer.from("x".repeat(300)).toString("hex")).length).toBeLessThanOrEqual(120);
    expect(decodeHistoryText("zz")).toBe("");
    expect(decodeHistoryText("abc")).toBe("");
    expect(decodeHistoryText(42)).toBe("");
  });

  test("the artwork an event is about; another token's id is never read as one", () => {
    expect(tokenIdOf(event(collection, "retired", "2"))).toBe("2");
    expect(tokenIdOf(event(sale, "sale_set", { token_id: "0" }))).toBe("0");
    expect(tokenIdOf(event(sale, "all_paused", true))).toBeNull();
    expect(tokenIdOf(event(sale, "sale_removed", "x"))).toBeNull();
    expect(tokenIdOf(event(payout, "tokens_forwarded", { token: OUTSIDE, token_id: "0", amount: "5", wallet: GUARDIAN }))).toBeNull();
  });

  test("the contracts and tokens to look up are the ones that aren't his, each once", () => {
    const { names } = context();
    const events = [
      event(collection, "minter_added", sale),
      event(collection, "minter_vote", { by_admin: true, minter: OUTSIDE, approved: true }),
      event(collection, "minter_added", OUTSIDE),
      event(collection, "bought", { seller: OUTSIDE, token_id: "0" }),
      event(collection, "bought", { seller: offers, token_id: "0" }),
      event(payout, "tokens_forwarded", { token: wrappedTez, token_id: null, amount: "1", wallet: ADMIN }),
      event(payout, "tokens_forwarded", { token: "KT1XnTn74bUtxHfDtBmm2bGZAQfhPbvKWR8o", token_id: "3", amount: "1", wallet: ADMIN }),
    ];
    expect(outsideContracts(events, names)).toEqual([OUTSIDE, "KT1XnTn74bUtxHfDtBmm2bGZAQfhPbvKWR8o"]);
    expect(otherTokens(events)).toEqual([{ contract: "KT1XnTn74bUtxHfDtBmm2bGZAQfhPbvKWR8o", tokenId: "3" }]);
  });
});
