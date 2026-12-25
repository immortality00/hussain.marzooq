import { describe, expect, test } from "vitest";
import { buildWatchAlerts, decodeHistoryText, MAX_SECURITY_ALERTS, offerAlertKey, tokenIdOf, type ContractEvent, type WatchAlertContext } from "@/lib/nft/watch-alerts";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";

// The alerts for the contracts' events, from the payloads Shadownet's contracts really emit (read from TzKT on
// 2026-12-02; the vote events from hussain-nft-contracts' source).

const { collection, sale, payout } = TEZOS_CONTRACTS;
/** An address as the alerts shorten it: its first 7 and last 5 characters. */
const short = (address: string) => `${address.slice(0, 7)}…${address.slice(-5)}`;
const ADMIN = "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP";
const GUARDIAN = "tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb";
const COLLECTOR = "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq";
const AT = "2026-12-02T10:00:00Z"; // 14:00 in Dubai

let nextId = 900_000;
function event(contract: string, tag: string, payload: unknown, transactionId: number, timestamp = AT): ContractEvent {
  nextId += 1;
  return { id: nextId, level: 6_180_000, timestamp, contract, tag, payload, transactionId };
}

function context(operations: Record<number, string> = {}): WatchAlertContext {
  return {
    origins: new Map(Object.entries(operations).map(([id, hash]) => [Number(id), { hash, signer: ADMIN }])),
    names: new Map([
      [ADMIN, "the admin wallet"],
      [GUARDIAN, "the guardian and payout wallet"],
      [collection, "the collection"],
      [sale, "the sale contract"],
      [payout, "the payout contract"],
    ]),
    titles: new Map([["0", "Muse"], ["2", "Between the Seen"]]),
  };
}

describe("control events: one alert per operation, always security", () => {
  test("a lone payout vote says when it can pass and that the guardian can stop it", () => {
    const alerts = buildWatchAlerts([event(payout, "payout_vote", { candidate: COLLECTOR, by_admin: true, approved: false }, 1)], context({ 1: "opVote" }));
    expect(alerts.routine).toEqual([]);
    expect(alerts.security).toHaveLength(1);
    const { key, message } = alerts.security[0]!;
    expect(key).toBe("op:opVote");
    expect(message.title).toBe("Payout vote");
    expect(message.lines).toEqual([
      "The admin wallet voted for tz1cmeU…RgLWq as the payout wallet. Unless the guardian objects, it can take over from 4 Dec 2026, 14:00 Dubai time.",
      "Signed by the admin wallet (tz1YQYn…dEsAP), at 2 Dec 2026, 14:00 Dubai time on Shadownet.",
    ]);
    expect(message.body).toBe(message.lines[0]);
    expect(message.link).toEqual({ lead: "The operation on TzKT:", href: "https://shadownet.tzkt.io/opVote" });
    expect(message.url).toBe("/admin/nft?chain=tezos&focus=payout");
  });

  test("an objection (or a cancelled vote) says how long it blocks a change", () => {
    const { security } = buildWatchAlerts([event(payout, "payout_objection", true, 2)], context({ 2: "opObject" }));
    expect(security[0]!.message.title).toBe("Payout objection");
    expect(security[0]!.message.lines[0]).toBe(
      "The admin wallet objected to a new payout wallet, or cancelled its own vote. Until 11 Dec 2026, 14:00 Dubai time, no new payout wallet can take over on the guardian's vote alone."
    );
  });

  test("both wallets agreeing opens the change for 7 days; a contract's admin wallet names the contract", () => {
    const { security } = buildWatchAlerts(
      [event(sale, "admin_vote", { candidate: COLLECTOR, by_admin: false, approved: true }, 3)],
      context({ 3: "opApproved" })
    );
    expect(security[0]!.message.title).toBe("Admin wallet vote — sale contract");
    expect(security[0]!.message.lines[0]).toBe(
      "Both wallets voted for tz1cmeU…RgLWq as the sale contract's admin wallet. It can take over until 9 Dec 2026, 14:00 Dubai time."
    );
  });

  test("a change taking effect names the new wallet", () => {
    const { security } = buildWatchAlerts(
      [event(payout, "payout_changed", COLLECTOR, 4), event(collection, "guardian_changed", COLLECTOR, 5)],
      context({ 4: "opPayout", 5: "opGuardian" })
    );
    expect(security.map((alert) => alert.message.title)).toEqual(["Payout wallet changed", "Guardian changed — collection"]);
    expect(security[0]!.message.lines[0]).toBe("tz1cmeU…RgLWq is now the payout wallet: every sale and royalty goes to it.");
    expect(security[1]!.message.lines[0]).toBe("tz1cmeU…RgLWq is now the collection's guardian.");
  });

  test("a minter both wallets voted for is one alert, titled by what happened", () => {
    const { security } = buildWatchAlerts(
      [event(collection, "minter_vote", { minter: sale, approved: true, by_admin: true }, 6), event(collection, "minter_added", sale, 6)],
      context({ 6: "opMinter" })
    );
    expect(security).toHaveLength(1);
    expect(security[0]!.message.title).toBe("Minter added");
    expect(security[0]!.message.lines.slice(0, 2)).toEqual([
      `Both wallets voted to add the sale contract (${short(sale)}) as a minter.`,
      `The sale contract (${short(sale)}) can now sell copies.`,
    ]);
  });

  test("pausing every sale, and an event the site doesn't know, are security alerts", () => {
    const { security } = buildWatchAlerts(
      [event(sale, "all_paused", true, 7), event(sale, "all_paused", false, 8), event(sale, "drain_all", {}, 9)],
      context({ 7: "opPause", 8: "opResume", 9: "opOdd" })
    );
    expect(security.map((alert) => alert.message.title)).toEqual(["All sales paused", "All sales resumed", "Unknown contract event"]);
    expect(security[2]!.message.lines[0]).toBe("The sale contract emitted “drain_all”, an event this site doesn't know.");
  });

  test(`more than ${MAX_SECURITY_ALERTS} operations: the rest share one alert`, () => {
    const events = Array.from({ length: 8 }, (_, i) => event(sale, "all_paused", i % 2 === 0, 100 + i));
    const { security } = buildWatchAlerts(events, context(Object.fromEntries(events.map((e, i) => [100 + i, `op${i}`]))));
    expect(security).toHaveLength(MAX_SECURITY_ALERTS);
    expect(security[4]!.message.title).toBe("4 more contract changes");
    expect(security[4]!.message.lines).toHaveLength(5);
  });

  test("an operation TzKT didn't name is still alerted, with no link", () => {
    const { security } = buildWatchAlerts([event(sale, "all_paused", true, 99)], context());
    expect(security[0]!.key).toMatch(/^op:event-\d+$/);
    expect(security[0]!.message.link).toBeUndefined();
    expect(security[0]!.message.lines[1]).toBe("At 2 Dec 2026, 14:00 Dubai time on Shadownet.");
  });
});

describe("sales: one summary a check", () => {
  test("a purchase with its rights is one sale; the rights it added and the collection's own record of it are not more alerts", () => {
    const events = [
      event(collection, "commercial_rights_added", { paid: "2000000", holder: COLLECTOR, token_id: "0" }, 11),
      event(sale, "sold", { paid: "3000000", buyer: ADMIN, quantity: "1", token_id: "0", recipient: COLLECTOR, commercial: true }, 10),
      // v4: the collection announces every purchase too; through the site's own sale contract, `sold` says it.
      event(collection, "bought", { seller: sale, buyer: ADMIN, token_id: "0", quantity: "1", created: "0", recipient: COLLECTOR, commercial: true, paid: "3000000" }, 12),
    ];
    const alerts = buildWatchAlerts(events, context({ 10: "opBuy", 11: "opBuy", 12: "opBuy" }));
    expect(alerts.security).toEqual([]);
    expect(alerts.routine).toHaveLength(1);
    const { key, message } = alerts.routine[0]!;
    expect(key).toBe(`sales:${events[1]!.id}`);
    expect(message.title).toBe("Sold — “Muse”");
    expect(message.lines[0]).toBe("“Muse” sold for 3 XTZ with its commercial rights, to tz1cmeU…RgLWq, paid by the admin wallet (tz1YQYn…dEsAP).");
  });

  test("free claims say so; several sales add up what was paid", () => {
    const events = [
      event(sale, "sold", { paid: "2", buyer: COLLECTOR, quantity: "2", token_id: "5", recipient: COLLECTOR, commercial: false }, 20),
      event(sale, "sold", { paid: "4000000", buyer: COLLECTOR, quantity: "2", token_id: "2", recipient: COLLECTOR, commercial: false }, 21),
      event(sale, "commercial_rights_sold", { paid: "1500000", holder: COLLECTOR, token_id: "2" }, 22),
    ];
    const { routine } = buildWatchAlerts(events, context({ 20: "a", 21: "b", 22: "c" }));
    const { message } = routine[0]!;
    expect(message.title).toBe("3 sales");
    expect(message.lines).toEqual([
      "Token #5 ×2 collected free, to tz1cmeU…RgLWq.",
      "“Between the Seen” ×2 sold for 4 XTZ, to tz1cmeU…RgLWq.",
      "The commercial rights of “Between the Seen” sold to tz1cmeU…RgLWq for 1.5 XTZ.",
      "5.5 XTZ in all.",
      "On Shadownet, 2 Dec 2026, 14:00 Dubai time.",
    ]);
    expect(message.body.startsWith("3 sales, 5.5 XTZ in all.")).toBe(true);
  });

  test("a purchase through any sale contract but the site's is a security alert of its own", () => {
    const other = "KT1UErZCry4DLRwqwWon5tECgpKRaMfQ5yEP";
    const alerts = buildWatchAlerts(
      [event(collection, "bought", { seller: other, buyer: COLLECTOR, token_id: "2", quantity: "2", created: "0", recipient: COLLECTOR, commercial: false, paid: "4000000" }, 60)],
      context({ 60: "opOther" })
    );
    expect(alerts.routine).toEqual([]);
    expect(alerts.security).toHaveLength(1);
    expect(alerts.security[0]!.key).toBe("op:opOther");
    expect(alerts.security[0]!.message.title).toBe("Purchase through another sale contract");
    expect(alerts.security[0]!.message.lines[0]).toBe(
      `“Between the Seen” ×2 was bought for 4 XTZ through ${short(other)}, not the site's sale contract, for tz1cmeU…RgLWq.`
    );
  });

  test("a single free claim is titled Collected", () => {
    const { routine } = buildWatchAlerts(
      [event(sale, "sold", { paid: "1", buyer: COLLECTOR, quantity: "1", token_id: "0", recipient: COLLECTOR, commercial: false }, 30)],
      context({ 30: "x" })
    );
    expect(routine[0]!.message.title).toBe("Collected — “Muse”");
  });
});

describe("artwork changes: one summary a check", () => {
  test("registering, listing, history and pauses are routine, in one alert", () => {
    const events = [
      event(collection, "registered", { cap: "1", floor: "1000000", mint_end: null, token_id: "0", metadata_uri: "69", commercial_floor: "2000000" }, 40),
      event(sale, "sale_set", { end: null, price: "1000000", start: "2026-11-16T11:00:00Z", token_id: "0", max_per_wallet: "1" }, 41),
      event(collection, "history_added", { uri: null, text: "65786869626974656420617320612074657374", index: "0", token_id: "2" }, 42),
      event(sale, "sale_paused", { paused: true, token_id: "2" }, 43),
      event(sale, "sale_removed", "2", 44),
      event(sale, "commercial_price_set", { price: "2000000", token_id: "0" }, 45),
      event(sale, "commercial_price_removed", "0", 46),
      event(collection, "retired", "7", 47),
      event(collection, "registered", { cap: null, floor: "1", mint_end: "2026-12-31T20:00:00Z", token_id: "8", metadata_uri: "69", commercial_floor: null }, 48),
      event(collection, "closed", { token_id: "2", burned: "7" }, 49),
      event(collection, "closed", { token_id: "0", burned: "1" }, 50),
      event(collection, "closed", { token_id: "8", burned: "0" }, 51),
      event(sale, "sale_set", { end: null, price: "1", start: "2026-11-16T11:00:00Z", token_id: "8", max_per_wallet: "1" }, 52),
    ];
    const alerts = buildWatchAlerts(events, context());
    expect(alerts.security).toEqual([]);
    const { key, message } = alerts.routine[0]!;
    expect(key).toBe(`artwork:${events[0]!.id}`);
    expect(message.title).toBe("13 artwork changes");
    expect(message.lines).toEqual([
      "“Muse” registered as token #0: a 1/1, floor 1 XTZ, commercial rights from 2 XTZ.",
      "“Muse” listed at 1 XTZ, from 16 Nov 2026, 15:00 Dubai time, up to 1 per wallet.",
      "Added to the history of “Between the Seen”: “exhibited as a test”.",
      "The sale of “Between the Seen” is paused.",
      "The listing of “Between the Seen” was removed.",
      "The commercial rights of “Muse” are offered at 2 XTZ.",
      "The commercial rights of “Muse” are no longer offered.",
      "Token #7 retired: its copies were destroyed and it can never be sold.",
      "Token #8 registered: an open edition until 1 Jan 2027, 00:00 Dubai time, free.",
      "The edition of “Between the Seen” closed: the 7 copies the collection held were destroyed, and nothing more can be bought.",
      "The edition of “Muse” closed: the copy the collection held was destroyed, and nothing more can be bought.",
      "The edition of token #8 closed: nothing more can be bought.",
      "Token #8 listed free, from 16 Nov 2026, 15:00 Dubai time, up to 1 per wallet.",
      "On Shadownet, 2 Dec 2026, 14:00 Dubai time.",
    ]);
  });

  test("rights added outside a purchase are an artwork change", () => {
    const { routine } = buildWatchAlerts([event(collection, "commercial_rights_added", { paid: "2000000", holder: COLLECTOR, token_id: "0" }, 50)], context({ 50: "lone" }));
    expect(routine[0]!.message.title).toBe("Commercial rights added — “Muse”");
    expect(routine[0]!.message.lines[0]).toBe("tz1cmeU…RgLWq received the commercial rights of “Muse” for 2 XTZ.");
  });
});

describe("each alert opens the place that shows it", () => {
  const urlOf = (events: ContractEvent[], mediaIds?: Map<string, string>) => {
    const alerts = buildWatchAlerts(events, { ...context({ 1: "op1", 2: "op2", 3: "op3", 4: "op4" }), mediaIds });
    return [...alerts.security, ...alerts.routine].map(({ message }) => message.url);
  };

  test("a wallet's vote opens that wallet's row; a minter the Collection contract; all sales the Sale contract", () => {
    expect(urlOf([event(collection, "admin_vote", { candidate: COLLECTOR, by_admin: false, approved: false }, 1)])).toEqual([
      "/admin/nft?chain=tezos&focus=admin",
    ]);
    expect(urlOf([event(sale, "guardian_objection", true, 1)])).toEqual(["/admin/nft?chain=tezos&focus=guardian"]);
    expect(urlOf([event(collection, "minter_added", sale, 1)])).toEqual(["/admin/nft?chain=tezos&focus=minters"]);
    expect(urlOf([event(sale, "all_paused", true, 1)])).toEqual(["/admin/nft?chain=tezos&focus=sale"]);
  });

  test("an event the site doesn't know opens the row of the contract that emitted it", () => {
    expect(urlOf([event(payout, "mystery", "1", 1)])).toEqual(["/admin/nft?chain=tezos&focus=payout-contract"]);
  });

  test("one artwork opens its token panel; one the site doesn't have, the Collection contract; several, the NFT list", () => {
    const ids = new Map([["0", "66f1c0ffee0000000000aa01"]]);
    expect(urlOf([event(sale, "sale_removed", "0", 1)], ids)).toEqual(["/admin/media?edit=66f1c0ffee0000000000aa01&step=media"]);
    expect(urlOf([event(sale, "sold", { token_id: "0", quantity: "1", recipient: COLLECTOR, buyer: COLLECTOR, paid: "2000000", commercial: false }, 1)], ids)).toEqual([
      "/admin/media?edit=66f1c0ffee0000000000aa01&step=media",
    ]);
    expect(urlOf([event(collection, "retired", "7", 1)], ids)).toEqual(["/admin/nft?chain=tezos&focus=collection"]);
    expect(urlOf([event(sale, "sale_removed", "0", 1), event(sale, "sale_removed", "2", 2)], ids)).toEqual(["/admin/media/list?category=nft"]);
  });

  test("the alert for the operations past the first four opens the Wallets section", () => {
    const votes = [1, 2, 3, 4, 5, 6].map((n) => event(payout, "payout_objection", true, 100 + n));
    const alerts = buildWatchAlerts(votes, context(Object.fromEntries(votes.map((vote, n) => [vote.transactionId!, `op${n}`]))));
    expect(alerts.security.at(-1)!.message.url).toBe("/admin/nft?chain=tezos&focus=wallets");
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

  test("the token an event is about", () => {
    expect(tokenIdOf(event(collection, "retired", "2", 1))).toBe("2");
    expect(tokenIdOf(event(sale, "sale_set", { token_id: "0" }, 1))).toBe("0");
    expect(tokenIdOf(event(sale, "all_paused", true, 1))).toBeNull();
    expect(tokenIdOf(event(sale, "sale_removed", "x", 1))).toBeNull();
  });
});

describe("offers (NFT3i)", () => {
  const { offers } = TEZOS_CONTRACTS;
  const offerContext = () => {
    const ctx = context({ 70: "opOffer", 71: "opWithdraw", 72: "opHeld", 73: "opHeld", 74: "opHolder", 75: "opRoyalty", 76: "opPause" });
    ctx.names.set(offers, "the offers contract");
    return { ...ctx, mediaIds: new Map([["0", "66f1c0ffee0000000000aa01"]]) };
  };

  test("a new offer is its own alert, opening the Collections page's Offers; the rest join the summaries", () => {
    const events = [
      event(offers, "offer_made", { offer_id: "0", maker: COLLECTOR, token_id: "0", amount: "12000000", expiry: "2026-12-09T10:00:00Z" }, 70),
      event(offers, "offer_withdrawn", { offer_id: "1", maker: COLLECTOR, token_id: "2", amount: "3000000" }, 71),
      event(offers, "offer_accepted", { offer_id: "2", token_id: "0", maker: COLLECTOR, amount: "12000000", seller: collection, royalty: "0" }, 72),
      // The collection announces the purchase too; the offer's acceptance says it.
      event(collection, "bought", { seller: offers, buyer: offers, token_id: "0", quantity: "1", created: "0", recipient: COLLECTOR, commercial: false, paid: "12000000" }, 73),
      event(offers, "offer_accepted", { offer_id: "3", token_id: "2", maker: COLLECTOR, amount: "10000000", seller: GUARDIAN, royalty: "1000000" }, 74),
      event(offers, "royalty_set", { token_id: "2", royalty: "1000" }, 75),
    ];
    const alerts = buildWatchAlerts(events, offerContext());
    expect(alerts.security).toEqual([]);
    expect(alerts.offers).toHaveLength(1);
    expect(alerts.offers[0]!.key).toBe(offerAlertKey(0));
    expect(alerts.offers[0]!.message).toMatchObject({
      title: "Offer — “Muse”",
      lines: ["tz1cmeU…RgLWq offered 12 XTZ for “Muse”, until 9 Dec 2026, 14:00 Dubai time.", "On Shadownet, 2 Dec 2026, 14:00 Dubai time."],
      url: "/admin/nft?chain=tezos&focus=offers",
    });
    const [changes, sales] = alerts.routine;
    expect(changes!.message.lines.slice(0, 2)).toEqual([
      "tz1cmeU…RgLWq withdrew its offer of 3 XTZ for “Between the Seen”.",
      "“Between the Seen”'s royalty for offers is recorded: 10%.",
    ]);
    expect(sales!.message.title).toBe("2 sales");
    expect(sales!.message.lines).toEqual([
      "“Muse” sold to tz1cmeU…RgLWq for 12 XTZ, their accepted offer. The tez went to the payout wallet.",
      "The guardian and payout wallet (tz1cFy3…KkJwb) sold a copy of “Between the Seen” to tz1cmeU…RgLWq for 10 XTZ, accepting an offer; 1 XTZ royalty.",
      "13 XTZ in all.",
      "On Shadownet, 2 Dec 2026, 14:00 Dubai time.",
    ]);
  });

  test("an accepted offer is a sale and nothing else: never a purchase through another sale contract", () => {
    const alerts = buildWatchAlerts(
      [
        event(collection, "bought", { seller: offers, buyer: offers, token_id: "0", quantity: "1", created: "0", recipient: COLLECTOR, commercial: false, paid: "3000000" }, 73),
        event(offers, "offer_accepted", { offer_id: "2", token_id: "0", maker: COLLECTOR, amount: "3000000", seller: collection, royalty: "0" }, 72),
      ],
      offerContext()
    );
    expect(alerts.security).toEqual([]);
    expect(alerts.offers).toEqual([]);
    expect(alerts.routine.map((entry) => entry.message.title)).toEqual(["Offer accepted — “Muse”"]);
  });

  test("a mint that records its royalty for offers in the same approval is told once, as the mint", () => {
    const ctx = offerContext();
    ctx.origins.set(77, ctx.origins.get(75)!);
    const alerts = buildWatchAlerts(
      [event(collection, "registered", { token_id: "2", cap: "1" }, 77), event(offers, "royalty_set", { token_id: "2", royalty: "1000" }, 75)],
      ctx
    );
    expect(alerts.routine).toHaveLength(1);
    expect(alerts.routine[0]!.message.lines.join(" ")).not.toContain("royalty for offers");
  });

  test("Pause all sales is one alert naming offers too", () => {
    const alerts = buildWatchAlerts([event(sale, "all_paused", true, 76), event(offers, "all_paused", true, 76)], offerContext());
    expect(alerts.security).toHaveLength(1);
    expect(alerts.security[0]!.message.lines.slice(0, 2)).toEqual(["Every sale is paused.", "Offers are paused too."]);
  });
});

describe("royalties sent on from the payout contract (NFT3e)", () => {
  const forwarded = (payload: Record<string, unknown>) =>
    buildWatchAlerts([event(TEZOS_CONTRACTS.payout, "tokens_forwarded", { wallet: GUARDIAN, ...payload }, 78)], context({ 78: "opForward" }));

  test("objkt's wrapped tez: news that opens the payout contract's row, never an unknown event", () => {
    const alerts = forwarded({ token: TEZOS_CONTRACTS.wrappedTez, token_id: null, amount: "1250000" });
    expect(alerts.security).toEqual([]);
    expect(alerts.routine).toHaveLength(1);
    expect(alerts.routine[0]!.message).toMatchObject({ title: "Royalties sent on", url: "/admin/nft?chain=tezos&focus=payout-contract" });
    expect(alerts.routine[0]!.message.lines[0]).toMatch(/^1\.25 oXTZ went on from the payout contract to the guardian and payout wallet/);
  });

  test("another token's id is never read as an artwork's", () => {
    const other = event(TEZOS_CONTRACTS.payout, "tokens_forwarded", { token: "KT1XnTn74bUtxHfDtBmm2bGZAQfhPbvKWR8o", token_id: "0", amount: "5", wallet: GUARDIAN }, 78);
    expect(tokenIdOf(other)).toBeNull();
    expect(forwarded({ token: "KT1XnTn74bUtxHfDtBmm2bGZAQfhPbvKWR8o", token_id: "0", amount: "5" }).routine[0]!.message.lines[0]).toMatch(
      /^Royalties in another token \(KT1XnTn…KWR8o\) went on from the payout contract/
    );
  });
});
