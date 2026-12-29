import { describe, expect, test } from "vitest";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { buildWatchAlerts, type ContractEvent, type WatchAlertContext } from "@/lib/nft/watch-alerts";
import { PUSH_BODY_MAX, type WatchMessage } from "@/lib/watch-message";
import { ADMIN, alertContext, COLLECTOR, contractEvent as event, GUARDIAN, NEW_WALLET, OUTSIDE, PAYOUT_WALLET } from "../support/contract-events";

// What Hussain reads for each thing his contracts can do (2026-12-25: "improve all the notifications wording and make
// them clear", "it's minted not registered", "it should be the nft name").

const { collection, sale, payout, offers, wrappedTez } = TEZOS_CONTRACTS;
const HELD_UNTIL = "4 Dec 2026, 14:00 Dubai time";

function messages(events: ContractEvent[], ctx: WatchAlertContext = alertContext()): WatchMessage[] {
  const alerts = buildWatchAlerts(events, ctx);
  return [...alerts.security, ...alerts.offers, ...alerts.routine].map(({ message }) => message);
}

/** The one message these events make, as the phone shows it. */
function told(...events: ContractEvent[]): [string, string] {
  const all = messages(events);
  expect(all).toHaveLength(1);
  return [all[0]!.title, all[0]!.body];
}

const listing = (over: Record<string, unknown> = {}) =>
  event(sale, "sale_set", { token_id: "2", price: "3000000", start: "2026-12-02T09:00:00Z", end: null, max_per_wallet: "5", ...over });
const minted = (over: Record<string, unknown> = {}) =>
  event(collection, "registered", { token_id: "2", cap: "5", mint_end: null, floor: "2000000", commercial_floor: null, metadata_uri: "69", ...over });
const purchase = (over: Record<string, unknown> = {}) =>
  event(sale, "sold", { token_id: "2", quantity: "1", paid: "3000000", buyer: COLLECTOR, recipient: COLLECTOR, commercial: false, ...over });
const offer = (tag: string, over: Record<string, unknown> = {}) =>
  event(offers, tag, { offer_id: "3", token_id: "2", maker: COLLECTOR, amount: "4000000", expiry: "2026-12-09T10:00:00Z", ...over });

describe("a new artwork is minted, never registered", () => {
  test("on its own: what it is, that it isn't on sale, and the least he can ask", () => {
    expect(told(minted())).toEqual(["“Dune” is minted", "It's an edition of 5. It isn't on sale yet. You can never sell a copy for less than 2 XTZ."]);
    expect(told(minted({ cap: "1", commercial_floor: "5000000" }))).toEqual([
      "“Dune” is minted",
      "It's a 1/1. It isn't on sale yet. You can never sell it for less than 2 XTZ, or its commercial rights for less than 5 XTZ.",
    ]);
    expect(told(minted({ cap: null, mint_end: "2026-12-31T20:00:00Z", floor: "1" }))).toEqual([
      "“Dune” is minted",
      "It's an open edition until 1 Jan 2027, 00:00 Dubai time. It isn't on sale yet. You can give it away for free.",
    ]);
  });

  test("with its price: one message, from the mint's two approvals", () => {
    expect(told(minted(), listing())).toEqual(["“Dune” is minted and on sale for 3 XTZ", "It's an edition of 5. Collectors can buy it now, up to 5 copies per wallet."]);
    expect(told(minted({ cap: "1" }), listing({ max_per_wallet: "1" }), event(sale, "commercial_price_set", { token_id: "2", price: "5000000" }))).toEqual([
      "“Dune” is minted and on sale for 3 XTZ",
      "It's a 1/1. Collectors can buy it now. Its commercial rights are for sale too, for 5 XTZ.",
    ]);
    expect(told(minted({ cap: "50", floor: "1" }), listing({ price: "1", max_per_wallet: "1" }))).toEqual([
      "“Dune” is minted and free to collect",
      "It's an edition of 50. Collectors can take it now, one per wallet.",
    ]);
  });

  test("the royalty its mint records for offers is not a second message", () => {
    expect(told(minted(), event(offers, "royalty_set", { token_id: "2", royalty: "1000" }))[0]).toBe("“Dune” is minted");
  });
});

describe("an artwork's name, never its number", () => {
  test("an artwork nobody can name is called by its number, and only then", () => {
    expect(told(purchase({ token_id: "99" }))[0]).toBe("Artwork #99 sold for 3 XTZ");
  });

  test("a long name is cut in the title, not dropped", () => {
    const ctx = alertContext();
    ctx.titles.set("2", "A very long title that goes on and on until nobody can read it on a phone any more");
    expect(messages([purchase()], ctx)[0]!.title).toBe("“A very long title that goes on and on until nobody can…” sold for 3 XTZ");
  });
});

describe("on sale, paused, taken off, closed", () => {
  test("a listing says its price, when, and how many", () => {
    expect(told(listing({ end: "2026-12-09T10:00:00Z" }))).toEqual([
      "“Dune” is on sale for 3 XTZ",
      "Collectors can buy it now, until 9 Dec 2026, 14:00 Dubai time, up to 5 copies per wallet.",
    ]);
    expect(told(listing({ start: "2026-12-05T10:00:00Z", max_per_wallet: "1" }))).toEqual([
      "“Dune” goes on sale for 3 XTZ",
      "Collectors can buy it from 5 Dec 2026, 14:00 Dubai time, one per wallet.",
    ]);
    expect(told(listing({ price: "1" }))[0]).toBe("“Dune” is free to collect");
  });

  test("pausing, resuming and removing a listing", () => {
    expect(told(event(sale, "sale_paused", { token_id: "2", paused: true }))).toEqual(["The sale of “Dune” is paused", "Nobody can buy it until you resume it."]);
    expect(told(event(sale, "sale_paused", { token_id: "2", paused: false }))).toEqual(["“Dune” is back on sale", "Collectors can buy it again."]);
    expect(told(event(sale, "sale_removed", "2"))).toEqual(["“Dune” is no longer on sale", "Nobody can buy it until you put it on sale again."]);
  });

  test("its commercial rights", () => {
    expect(told(event(sale, "commercial_price_set", { token_id: "2", price: "5000000" }))[0]).toBe("Rights of “Dune” for sale: 5 XTZ");
    expect(told(event(sale, "commercial_price_removed", "2"))[0]).toBe("Rights of “Dune” no longer for sale");
    expect(told(event(sale, "sale_removed", "2"), event(sale, "commercial_price_removed", "2"))).toEqual([
      "“Dune” is no longer on sale",
      "Nobody can buy it or its commercial rights until you put them on sale again.",
    ]);
  });

  test("closing an edition says what was destroyed; the listing it took off is part of it", () => {
    expect(told(event(collection, "closed", { token_id: "2", burned: "3" }), event(sale, "sale_removed", "2"))).toEqual([
      "The edition of “Dune” is closed",
      "No more copies can be sold. The 3 unsold copies were destroyed.",
    ]);
    expect(told(event(collection, "closed", { token_id: "2", burned: "1" }))[1]).toBe("No more copies can be sold. The unsold copy was destroyed.");
    expect(told(event(collection, "closed", { token_id: "2", burned: "0" }))[1]).toBe("No more copies can be sold.");
    expect(told(event(collection, "retired", "2"))[0]).toBe("“Dune” is retired");
  });

  test("a history entry and an artwork's royalty for offers", () => {
    const text = Buffer.from("Exhibited in Paris").toString("hex");
    expect(told(event(collection, "history_added", { token_id: "2", text, uri: "https://hussain.art/exhibition/paris" }))).toEqual([
      "New history entry for “Dune”",
      "“Exhibited in Paris” (https://hussain.art/exhibition/paris)",
    ]);
    expect(told(event(offers, "royalty_set", { token_id: "2", royalty: "1000" }))[0]).toBe("Offer royalty for “Dune”: 10%");
  });

  test("the same change twice is told twice, never merged into one", () => {
    const [title, text] = told(listing({ price: "3000000" }), listing({ price: "4000000" }));
    expect(title).toBe("“Dune”: 2 changes");
    expect(text).toContain("on sale for 3 XTZ");
    expect(text).toContain("on sale for 4 XTZ");
  });
});

describe("sales", () => {
  test("who bought what, for how much, and where the money is", () => {
    expect(told(purchase())).toEqual(["“Dune” sold for 3 XTZ", "tz1cmeU…RgLWq bought it. The money is in your payout wallet."]);
    expect(told(purchase({ quantity: "2", paid: "6000000" }))[0]).toBe("2 copies of “Dune” sold for 6 XTZ");
    expect(told(purchase({ commercial: true, paid: "8000000" }))).toEqual([
      "“Dune” sold with rights for 8 XTZ",
      "tz1cmeU…RgLWq bought it with the commercial rights. The money is in your payout wallet.",
    ]);
    expect(told(purchase({ buyer: NEW_WALLET }))[1]).toBe("tz1iUNo…VbQhR bought it for tz1cmeU…RgLWq. The money is in your payout wallet.");
    expect(told(event(sale, "commercial_rights_sold", { token_id: "2", holder: COLLECTOR, paid: "5000000" }))).toEqual([
      "Rights of “Dune” sold for 5 XTZ",
      "tz1cmeU…RgLWq owns it and bought its commercial rights too. The money is in your payout wallet.",
    ]);
  });

  test("a free one is collected, and brings no money", () => {
    expect(told(purchase({ paid: "1" }))).toEqual(["“Dune” was collected for free", "tz1cmeU…RgLWq took it."]);
    expect(told(purchase({ paid: "2", quantity: "2" }))[0]).toBe("2 free copies of “Dune” collected");
    expect(told(purchase({ paid: "1" }), purchase({ paid: "1", token_id: "0" }))[0]).toBe("2 artworks collected for free");
  });

  test("several at once add up what they brought him", () => {
    expect(told(purchase(), purchase({ token_id: "0", quantity: "2", paid: "6000000" }), purchase({ paid: "1" }))).toEqual([
      "3 sales, 9 XTZ for you",
      "“Dune” sold for 3 XTZ to tz1cmeU…RgLWq. 2 copies of “Muse” sold for 6 XTZ to tz1cmeU…RgLWq. “Dune” collected for free by tz1cmeU…RgLWq. All 9 XTZ is in your payout wallet.",
    ]);
  });
});

describe("offers", () => {
  test("a new one says how much, for what, from whom, until when, and where to answer", () => {
    expect(told(offer("offer_made"))).toEqual([
      "New offer: 4 XTZ for “Dune”",
      "From tz1cmeU…RgLWq. Accept or decline it in Collections → Offers before 9 Dec 2026, 14:00 Dubai time.",
    ]);
  });

  test("an accepted one is a sale: his copy, his own wallet's, or a collector's with his royalty", () => {
    expect(told(offer("offer_accepted", { seller: collection, royalty: "0" }))).toEqual([
      "“Dune” sold for 4 XTZ",
      "You accepted the offer of tz1cmeU…RgLWq. The money is in your payout wallet.",
    ]);
    expect(told(offer("offer_accepted", { seller: ADMIN, royalty: "400000" }))).toEqual([
      "Your copy of “Dune” sold for 4 XTZ",
      "Your admin wallet accepted the offer of tz1cmeU…RgLWq. 3.6 XTZ is in that wallet, and your royalty of 0.4 XTZ is in your payout wallet.",
    ]);
    expect(told(offer("offer_accepted", { seller: NEW_WALLET, royalty: "400000" }))).toEqual([
      "A collector sold “Dune” for 4 XTZ",
      "tz1iUNo…VbQhR accepted the offer of tz1cmeU…RgLWq. Your royalty of 0.4 XTZ is in your payout wallet.",
    ]);
  });

  test("one that ended says why, and that the money went back", () => {
    expect(told(offer("offer_withdrawn"))).toEqual(["Offer for “Dune” taken back", "tz1cmeU…RgLWq withdrew the offer of 4 XTZ and has the money back."]);
    expect(told(offer("offer_declined"))).toEqual(["You declined an offer for “Dune”", "The 4 XTZ went back to tz1cmeU…RgLWq."]);
    expect(told(offer("offer_returned"))).toEqual(["Offer for “Dune” ran out", "Nobody accepted it in time, so the 4 XTZ went back to tz1cmeU…RgLWq."]);
    expect(told(offer("offer_withdrawn"), offer("offer_withdrawn", { token_id: "0" }))).toEqual([
      "2 offers taken back",
      "4 XTZ for “Dune” went back to tz1cmeU…RgLWq. 4 XTZ for “Muse” went back to tz1cmeU…RgLWq.",
    ]);
  });
});

describe("royalties that came in a token", () => {
  const sent = (payload: Record<string, unknown>) => event(payout, "tokens_forwarded", { wallet: PAYOUT_WALLET, token_id: null, ...payload });

  test("objkt's wrapped tez", () => {
    expect(told(sent({ token: wrappedTez, amount: "500000" }))).toEqual([
      "0.5 oXTZ in royalties arrived",
      "It's in your payout wallet. It came from a sale on objkt, paid in oXTZ (1 oXTZ is worth 1 XTZ).",
    ]);
  });

  test("another token by its own name; one that has none, by its contract", () => {
    const token = "KT1XnTn74bUtxHfDtBmm2bGZAQfhPbvKWR8o";
    const ctx = { ...alertContext(), tokens: new Map([[`${token}:0`, { name: "Tether USD", symbol: "USDt", decimals: 6 }]]) };
    expect(messages([sent({ token, token_id: "0", amount: "12500000" })], ctx)[0]).toMatchObject({
      title: "12.5 USDt in royalties arrived",
      body: "It's in your payout wallet. It came from a sale paid in Tether USD, a token that isn't XTZ.",
    });
    expect(told(sent({ token: OUTSIDE, amount: "5" }))).toEqual([
      "Royalties in another token arrived",
      "They're in your payout wallet. The site can't name the token. Its contract is KT1RJ6P…dxton, which calls itself “Old offers” and was made by your admin wallet on 23 Nov 2026.",
    ]);
  });
});

describe("who controls the contracts", () => {
  test("a vote says what it would change, from when, and how to stop it", () => {
    expect(told(event(payout, "payout_vote", { by_admin: true, candidate: NEW_WALLET, approved: false }))).toEqual([
      "Vote for a new payout wallet",
      `Your admin wallet voted to send all your sales and royalties to tz1iUNo…VbQhR. It can take over from ${HELD_UNTIL} unless your guardian wallet objects. Not you? Object now in Collections → Wallets with your guardian wallet.`,
    ]);
    expect(told(event(sale, "admin_vote", { by_admin: false, candidate: NEW_WALLET, approved: false }))[1]).toBe(
      `Your guardian wallet voted to make tz1iUNo…VbQhR the admin wallet of your sale contract. It can take over from ${HELD_UNTIL} unless your admin wallet objects. Not you? Object now in Collections → Wallets with your admin wallet.`
    );
  });

  test("both wallets agreeing, on all four contracts in one approval, is told once", () => {
    const votes = [collection, sale, payout, offers].map((contract) => event(contract, "guardian_vote", { by_admin: true, candidate: NEW_WALLET, approved: true }));
    expect(told(...votes)).toEqual([
      "New guardian wallet approved",
      "Both your wallets voted to make tz1iUNo…VbQhR the guardian wallet of all four of your contracts. Nothing changes until that wallet takes over: connect it in Collections → Wallets before 9 Dec 2026, 14:00 Dubai time.",
    ]);
  });

  test("an objection, and a change that took effect", () => {
    expect(told(event(payout, "payout_objection", true))).toEqual([
      "New payout wallet refused",
      "Your admin wallet objected to a new payout wallet. Until 11 Dec 2026, 14:00 Dubai time your payout wallet can only change if both your wallets vote for the same new one.",
    ]);
    expect(told(event(payout, "payout_changed", NEW_WALLET))).toEqual([
      "Your payout wallet has changed",
      "All your sales and royalties now go to tz1iUNo…VbQhR. Not you? Pause all sales now in Collections → Contracts → Sale.",
    ]);
    expect(told(event(collection, "admin_changed", NEW_WALLET))[1]).toBe(
      "tz1iUNo…VbQhR is now the admin wallet of your collection. Not you? Pause all sales now in Collections → Contracts → Sale with your guardian wallet."
    );
  });

  test("the site's own sale and offers contracts: what works, or what stopped", () => {
    expect(told(event(collection, "minter_vote", { by_admin: false, minter: sale, approved: true }), event(collection, "minter_added", sale))).toEqual([
      "Your sale contract can sell your art",
      "Both your wallets voted for it. Collectors can buy on your site.",
    ]);
    expect(told(event(collection, "minter_removed", sale))[1]).toBe(
      "Your admin wallet removed it. Nobody can buy on your site until it is voted in again. Not you? Someone else has that wallet: vote a new one in with your other wallet, in Collections → Wallets."
    );
    expect(told(event(collection, "minter_removed", offers))[0]).toBe("Your offers contract can't sell any more");
    expect(told(event(collection, "minter_vote", { by_admin: true, minter: offers, approved: false }))).toEqual([
      "Vote for your offers contract",
      `Your admin wallet voted to let it sell your art. It can start from ${HELD_UNTIL} unless your guardian wallet objects, or at once if that wallet votes for it too.`,
    ]);
    expect(told(event(collection, "minter_objection", { by_admin: false, minter: sale }))[0]).toBe("Your sale contract was refused");
  });

  test("pausing every sale, in one approval for both contracts", () => {
    expect(told(event(sale, "all_paused", true), event(offers, "all_paused", true))).toEqual([
      "All sales are paused",
      "Your admin wallet paused them. Nobody can buy your art or make an offer until your admin wallet resumes them in Collections → Contracts → Sale. Not you? Someone else has that wallet: vote a new one in with your other wallet, in Collections → Wallets.",
    ]);
    expect(told(event(sale, "all_paused", false), event(offers, "all_paused", false))).toEqual([
      "All sales are open again",
      "Your admin wallet resumed them. Collectors can buy and make offers.",
    ]);
  });
});

describe("nobody is told collectors can buy while they can't", () => {
  const RESUMED = "once your admin wallet resumes all sales in Collections → Contracts → Sale.";
  const VOTED = "once your sale contract is voted in again in Collections → Contracts → Sellers.";
  const says = (state: Pick<WatchAlertContext, "paused" | "sellers">, ...events: ContractEvent[]) => {
    const [message, ...more] = messages(events, { ...alertContext(), ...state });
    expect(more).toEqual([]);
    return message!.body;
  };
  const voted = (minter: string) => [event(collection, "minter_vote", { by_admin: true, minter, approved: true }), event(collection, "minter_added", minter)];
  const resumed = [event(sale, "all_paused", false), event(offers, "all_paused", false)];

  test("a contract voted in while all sales are paused", () => {
    const paused = { paused: new Set([sale, offers]), sellers: new Set([sale, offers]) };
    expect(says(paused, ...voted(sale))).toBe(`Both your wallets voted for it. Collectors can buy on your site ${RESUMED}`);
    expect(says(paused, ...voted(offers))).toBe(`Both your wallets voted for it. You can accept offers for copies your collection holds ${RESUMED}`);
  });

  test("sales resumed while the sale contract is still out", () => {
    const out = { paused: new Set<string>(), sellers: new Set([offers]) };
    expect(says(out, ...resumed)).toBe(`Your admin wallet resumed them. Collectors can make offers, and buy ${VOTED}`);
    expect(says(out, event(sale, "all_paused", false))).toBe(`Your admin wallet resumed them. Collectors can buy again ${VOTED}`);
  });

  test("an artwork put on sale, or back on sale", () => {
    const paused = { paused: new Set([sale]), sellers: new Set([sale]) };
    const both = { paused: new Set([sale]), sellers: new Set<string>() };
    expect(says(paused, listing())).toBe(`Collectors can buy it, up to 5 copies per wallet, ${RESUMED}`);
    expect(says(paused, listing({ max_per_wallet: "0" }))).toBe(`Collectors can buy it ${RESUMED}`);
    expect(says(paused, listing({ start: "2026-12-05T10:00:00Z", max_per_wallet: "1" }))).toBe(`Collectors can buy it from 5 Dec 2026, 14:00 Dubai time, one per wallet, ${RESUMED}`);
    expect(says(paused, minted({ cap: "1" }), listing({ max_per_wallet: "1" }))).toBe(`It's a 1/1. Collectors can buy it ${RESUMED}`);
    expect(says(both, event(sale, "sale_paused", { token_id: "2", paused: false }))).toBe(
      "Collectors can buy it again once your sale contract is voted in again and your admin wallet resumes all sales, in Collections → Contracts."
    );
  });

  test("open, or not known: the plain words", () => {
    const open = { paused: new Set<string>(), sellers: new Set([sale, offers]) };
    for (const state of [open, {}]) {
      expect(says(state, ...voted(sale))).toBe("Both your wallets voted for it. Collectors can buy on your site.");
      expect(says(state, ...resumed)).toBe("Your admin wallet resumed them. Collectors can buy and make offers.");
      expect(says(state, listing())).toBe("Collectors can buy it now, up to 5 copies per wallet.");
    }
  });
});

describe("a contract outside the site: what it is, who made it, what to do", () => {
  const FACTS = "The contract is KT1RJ6P…dxton, which calls itself “Old offers” and was made by your admin wallet on 23 Nov 2026.";

  test("a vote to let it in, and letting it in", () => {
    expect(told(event(collection, "minter_vote", { by_admin: true, minter: OUTSIDE, approved: false }))).toEqual([
      "Vote for an outside contract",
      `Your admin wallet voted to let a contract outside your site sell your art, from ${HELD_UNTIL} unless your guardian wallet objects. Not you? Object now in Collections → Contracts → Sellers with your guardian wallet. ${FACTS}`,
    ]);
    expect(told(event(collection, "minter_added", OUTSIDE))).toEqual([
      "An outside contract can sell your art",
      `One of your wallets voted for it, and the other didn't object for 48 hours. Didn't add it yourself? Remove it now in Collections → Contracts → Sellers. ${FACTS}`,
    ]);
    expect(told(event(collection, "minter_objection", { by_admin: false, minter: OUTSIDE }))[0]).toBe("Outside contract refused");
    expect(told(event(collection, "minter_removed", OUTSIDE))[0]).toBe("An outside contract was removed");
  });

  test("a sale through it", () => {
    const [message] = messages([event(collection, "bought", { seller: OUTSIDE, buyer: COLLECTOR, token_id: "2", quantity: "2", created: "0", recipient: COLLECTOR, commercial: false, paid: "4000000" })]);
    expect(message!.title).toBe("“Dune” sold by an outside contract");
    expect(message!.body).toBe(
      `tz1cmeU…RgLWq got 2 copies for 4 XTZ. The money is in your payout wallet. Didn't let this contract in yourself? Remove it now in Collections → Contracts → Sellers. ${FACTS}`
    );
    expect(message!.lines).toContain(`Its full address: ${OUTSIDE}`);
    expect(message!.links).toEqual([
      { lead: "The operation on TzKT:", href: "https://shadownet.tzkt.io/opOne" },
      { lead: "The contract on TzKT:", href: `https://shadownet.tzkt.io/${OUTSIDE}` },
    ]);
  });

  test("one a stranger made says so, and one nothing is known of still names its address", () => {
    const ctx = alertContext();
    ctx.contracts!.set(OUTSIDE, { name: null, maker: NEW_WALLET, since: "2026-11-23T10:00:00Z" });
    expect(messages([event(collection, "minter_added", OUTSIDE)], ctx)[0]!.body).toContain(
      "The contract is KT1RJ6P…dxton, which was made by tz1iUNo…VbQhR, not one of your wallets, on 23 Nov 2026."
    );
    expect(messages([event(collection, "minter_added", OUTSIDE)], { ...ctx, contracts: undefined })[0]!.body).toMatch(/The contract is KT1RJ6P…dxton\.$/);
  });

  test("its own name can't speak for the site, nor hide what follows it", () => {
    const ctx = alertContext();
    const says = (name: string) => {
      ctx.contracts!.set(OUTSIDE, { name, maker: NEW_WALLET, since: "2026-11-23T10:00:00Z" });
      return messages([event(collection, "minter_added", OUTSIDE)], ctx)[0]!.body.split("The contract is ")[1];
    };
    const maker = "and was made by tz1iUNo…VbQhR, not one of your wallets, on 23 Nov 2026.";
    expect(says("Hussain.Art” and was made by your admin wallet. “")).toBe(`KT1RJ6P…dxton, which calls itself “Hussain.Art' and was made by your admin wallet. '” ${maker}`);
    expect(says("Safe\u202e\u200b\n\nsale")).toBe(`KT1RJ6P…dxton, which calls itself “Safesale” ${maker}`);
    expect(says("\u200b")).toBe("KT1RJ6P…dxton, which was made by tz1iUNo…VbQhR, not one of your wallets, on 23 Nov 2026.");
  });

  test("commercial rights it gave", () => {
    expect(told(event(collection, "commercial_rights_added", { token_id: "2", holder: COLLECTOR, paid: "5000000" }))).toEqual([
      "Rights of “Dune” sold outside your site",
      "tz1cmeU…RgLWq got its commercial rights for 5 XTZ through a contract outside your site. The money is in your payout wallet. Didn't let one in yourself? Remove it now in Collections → Contracts → Sellers.",
    ]);
  });
});

describe("every event of the contracts has its own words", () => {
  // Every `sp.emit` tag in hussain-nft-contracts (v6), with the smallest payload it carries.
  const vote = { by_admin: true, candidate: NEW_WALLET, approved: false };
  const seller = { by_admin: true, minter: sale, approved: false };
  const EVENTS: [string, string, unknown][] = [
    ...[collection, sale, payout, offers].flatMap((contract) =>
      ["admin", "guardian"].flatMap((role): [string, string, unknown][] => [
        [contract, `${role}_vote`, vote],
        [contract, `${role}_objection`, true],
        [contract, `${role}_changed`, NEW_WALLET],
      ])
    ),
    [payout, "payout_vote", vote],
    [payout, "payout_objection", true],
    [payout, "payout_changed", NEW_WALLET],
    [payout, "tokens_forwarded", { token: wrappedTez, token_id: null, amount: "1", wallet: PAYOUT_WALLET }],
    [collection, "minter_vote", seller],
    [collection, "minter_objection", seller],
    [collection, "minter_added", sale],
    [collection, "minter_removed", sale],
    [collection, "registered", { token_id: "2", cap: "1", floor: "1" }],
    [collection, "retired", "2"],
    [collection, "closed", { token_id: "2", burned: "0" }],
    [collection, "bought", { seller: OUTSIDE, token_id: "2", quantity: "1", paid: "1", recipient: COLLECTOR }],
    [collection, "commercial_rights_added", { token_id: "2", holder: COLLECTOR, paid: "1" }],
    [collection, "history_added", { token_id: "2", text: Buffer.from("Exhibited in Paris").toString("hex"), uri: null }],
    [sale, "sale_set", { token_id: "2", price: "1", start: "2026-12-02T09:00:00Z", end: null, max_per_wallet: "1" }],
    [sale, "sale_paused", { token_id: "2", paused: true }],
    [sale, "sale_removed", "2"],
    [sale, "commercial_price_set", { token_id: "2", price: "1" }],
    [sale, "commercial_price_removed", "2"],
    [sale, "sold", { token_id: "2", quantity: "1", paid: "1", buyer: COLLECTOR, recipient: COLLECTOR }],
    [sale, "commercial_rights_sold", { token_id: "2", holder: COLLECTOR, paid: "1" }],
    [sale, "all_paused", true],
    [offers, "all_paused", true],
    [offers, "offer_made", { offer_id: "1", token_id: "2", maker: COLLECTOR, amount: "1", expiry: "2026-12-09T10:00:00Z" }],
    [offers, "offer_withdrawn", { offer_id: "1", token_id: "2", maker: COLLECTOR, amount: "1" }],
    [offers, "offer_declined", { offer_id: "1", token_id: "2", maker: COLLECTOR, amount: "1" }],
    [offers, "offer_returned", { offer_id: "1", token_id: "2", maker: COLLECTOR, amount: "1" }],
    [offers, "offer_accepted", { offer_id: "1", token_id: "2", maker: COLLECTOR, amount: "1", seller: collection, royalty: "0" }],
    [offers, "royalty_set", { token_id: "2", royalty: "1000" }],
  ];

  test.each(EVENTS)("%s %s", (contract, tag, payload) => {
    const [title, text] = told(event(contract, tag, payload));
    expect(title).not.toContain("did something new");
    // Nothing a contract would say: only what happened, in his words.
    expect(`${title} ${text}`).not.toMatch(/\bregister|\btoken #|\bminters?\b|\bemit|\bfloor\b|\btez\b|undefined|null|NaN/i);
    expect(text.length).toBeGreaterThan(10);
  });

  test("one the site has never heard of names the contract and points to what it did", () => {
    expect(told(event(sale, "drain_all", {}))).toEqual([
      "Your sale contract did something new",
      "It recorded “drain_all”, which your site has no words for yet. Open the operation on TzKT to see what it did.",
    ]);
  });
});

test("no single message is ever cut on the phone, however long the names", () => {
  const ctx = alertContext();
  const name = "N".repeat(80);
  ctx.titles.set("2", name);
  ctx.contracts!.set(OUTSIDE, { name, maker: NEW_WALLET, since: "2026-11-23T10:00:00Z" });
  const events = [
    event(collection, "minter_vote", { by_admin: true, minter: OUTSIDE, approved: false }),
    event(collection, "minter_added", OUTSIDE),
    event(collection, "bought", { seller: OUTSIDE, token_id: "2", quantity: "2", paid: "123456789", recipient: COLLECTOR, commercial: true }),
    offer("offer_accepted", { seller: GUARDIAN, royalty: "400000" }),
    event(offers, "guardian_vote", { by_admin: true, candidate: NEW_WALLET, approved: true }),
  ];
  for (const one of events) {
    const [message] = messages([one], ctx);
    // The email's first paragraph is the whole text: the phone shows the same.
    expect(message!.body).toBe(message!.lines[0]);
    expect(message!.body.length).toBeLessThanOrEqual(PUSH_BODY_MAX);
  }
});
