import { describe, expect, test } from "vitest";
import {
  BURN_ADDRESS,
  addressGroups,
  lookalikeOf,
  recipientCheckRefusal,
  recipientRefusal,
  recipientWarnings,
  resembles,
} from "@/lib/nft/send-address";
import { burnTyped, burnWarnings } from "@/lib/nft/burn-warning";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";

const ADMIN = "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP";
const COLLECTOR = "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq";

describe("where a copy may be sent", () => {
  test("refuses what the text alone shows is wrong", () => {
    expect(recipientRefusal("", ADMIN)).toBe("Enter the address to send it to.");
    expect(recipientRefusal(`${COLLECTOR}%foo`, ADMIN)).toMatch(/entrypoint/);
    expect(recipientRefusal("tz9nothing", ADMIN)).toMatch(/isn't a Tezos address/);
    expect(recipientRefusal(`0x${"a".repeat(40)}`, ADMIN)).toMatch(/isn't a Tezos address/);
    expect(recipientRefusal(ADMIN, ADMIN)).toBe("That's the wallet sending it.");
    expect(recipientRefusal(BURN_ADDRESS, ADMIN)).toBe("That's the burn address. Use Burn instead.");
    for (const contract of [TEZOS_CONTRACTS.collection, TEZOS_CONTRACTS.sale, TEZOS_CONTRACTS.payout, TEZOS_CONTRACTS.offers]) {
      expect(recipientRefusal(contract, ADMIN)).toMatch(/collection's own contracts/);
    }
  });

  test("passes a wallet or another contract, spaces trimmed", () => {
    expect(recipientRefusal(`  ${COLLECTOR} `, ADMIN)).toBeNull();
    expect(recipientRefusal("KT1BQMaf7VLwAFmn6v4U3m9V8GBvdbCyM6Bf", ADMIN)).toBeNull();
  });

  test("a lookalike shares its ends with a known address, and never equals it", () => {
    const fake = `tz1YQYn8${"Z".repeat(23)}dEsAP`.slice(0, 36);
    expect(fake).toHaveLength(36);
    expect(resembles(fake, ADMIN)).toBe(true);
    expect(resembles(ADMIN, ADMIN)).toBe(false);
    expect(resembles(COLLECTOR, ADMIN)).toBe(false);
    // The last five alone are enough (what a wallet shows at the end).
    const tailOnly = `tz1Abc${"Q".repeat(25)}${ADMIN.slice(-5)}`;
    expect(tailOnly).toHaveLength(36);
    expect(resembles(tailOnly, ADMIN)).toBe(true);
    expect(lookalikeOf(fake, [COLLECTOR, ADMIN])).toBe(ADMIN);
    expect(lookalikeOf(COLLECTOR, [ADMIN])).toBeNull();
  });

  test("shows an address in groups of five after its prefix", () => {
    expect(addressGroups(ADMIN)).toEqual(["tz1", "YQYn8", "X4XbL", "VwA8r", "tSXah", "Jrej8", "Gd6dE", "sAP"]);
    expect(addressGroups(ADMIN).join("")).toBe(ADMIN);
  });

  test("a lookalike is refused; a contract, a never-used or a first-time address are warnings", () => {
    const clean = { sentBefore: true, lookalikeOf: null, contract: false, used: true };
    expect(recipientCheckRefusal(clean)).toBeNull();
    expect(recipientWarnings(clean)).toEqual([]);
    expect(recipientCheckRefusal({ ...clean, sentBefore: false, lookalikeOf: ADMIN })).toMatch(`looks like ${ADMIN}`);
    expect(recipientWarnings({ ...clean, sentBefore: false })).toEqual(["This wallet has never sent anything to this address before."]);
    expect(recipientWarnings({ ...clean, sentBefore: false, used: false })).toEqual(["This address has never been used on Tezos. Check it's the right one."]);
    expect(recipientWarnings({ ...clean, contract: true })[0]).toMatch(/contract, not a wallet/);
  });
});

describe("the burn warning", () => {
  test("says what is lost, for an edition and for a 1/1 with its rights", () => {
    expect(burnWarnings({ amount: 2, single: false, commercial: false })).toEqual([
      "This destroys 2 copies for good. It can't be undone.",
      "The edition won't reopen: burned copies still count as collected.",
    ]);
    expect(burnWarnings({ amount: 1, single: true, commercial: true })).toEqual([
      "This destroys the only copy for good. It can't be undone.",
      "The commercial rights are lost with it.",
    ]);
  });

  test("burns only once the word is typed, in any case", () => {
    expect(burnTyped("")).toBe(false);
    expect(burnTyped("bur")).toBe(false);
    expect(burnTyped(" burn ")).toBe(true);
    expect(burnTyped("BURN")).toBe(true);
  });
});
