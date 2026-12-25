import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Db } from "mongodb";
import { memory, memoryDb, resetMemoryDb } from "@/test/support/memory-db";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import type { SourceResult } from "@/lib/watch-findings";

// The checks every 10 minutes: balances under 1 tez, one alert per area (the domains; the wallets), an alert only on a
// finding's second run, and one that reached nobody sent again on the next run.

const { results, sent, balances, royalties, delivery, outcome } = vi.hoisted(() => {
  const results = { registry: null, dns: null, web: null } as Record<"registry" | "dns" | "web", SourceResult | Error | null>;
  return {
    results,
    sent: [] as { title: string; lines: string[]; url: string }[],
    balances: new Map<string, number>(),
    royalties: { waiting: 0 },
    delivery: { next: [] as { reached: boolean; failed: boolean }[] },
    outcome: (source: "registry" | "dns" | "web") => async () => {
      const result = results[source];
      if (result instanceof Error) throw result;
      return result ?? { ok: true, findings: [] };
    },
  };
});

vi.mock("@/lib/server/watch/domains", () => ({ checkRegistry: outcome("registry"), checkDns: outcome("dns"), checkWeb: outcome("web") }));
vi.mock("@/lib/server/tzkt", () => ({
  tzktStorage: async (contract: string) =>
    contract === TEZOS_CONTRACTS.payout
      ? { administrator: "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP", guardian: "tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb", payout: "tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb" }
      : { administrator: "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP", guardian: "tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb", payout: TEZOS_CONTRACTS.payout },
  tzktTokenBalance: async (account: string, token: string) =>
    account === TEZOS_CONTRACTS.payout && token === TEZOS_CONTRACTS.wrappedTez ? royalties.waiting : 0,
  tzktBalances: async (addresses: string[]) => new Map(addresses.flatMap((address) => (balances.has(address) ? [[address, balances.get(address)!]] : []))),
}));
vi.mock("@/lib/server/watch/deliver", () => ({
  deliverWatchAlert: async (message: { title: string; lines: string[]; url: string }) => {
    sent.push(message);
    return delivery.next.shift() ?? { reached: true, failed: false };
  },
  undelivered: (value: { reached: boolean; failed: boolean }) => !value.reached && value.failed,
}));

import { checkBalances } from "@/lib/server/watch/balances";
import { runPeriodicChecks } from "@/lib/server/watch/checks";

const db = memoryDb as unknown as Db;
const T0 = new Date("2026-12-02T10:00:00Z");
const at = (minutes: number) => new Date(T0.getTime() + minutes * 60_000);
const checks = () => memory.collections.watch_state?.find((doc) => doc._id === "checks") as { runAt: Date; sources: Record<string, { findings: { key: string; alertedAt: string | null }[] }> } | undefined;
const lockOff: SourceResult = { ok: true, findings: [{ key: "registry:hussain.art:lock", title: "Transfer lock off — hussain.art", text: "The transfer lock of hussain.art is off.", solved: "The transfer lock of hussain.art is on again." }] };

beforeEach(() => {
  resetMemoryDb();
  results.registry = results.dns = results.web = null;
  sent.length = 0;
  delivery.next = [];
  royalties.waiting = 0;
  balances.clear();
  balances.set("tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP", 844_584_168);
  balances.set("tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb", 2_000_000);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => vi.restoreAllMocks());

describe("checkBalances", () => {
  test("names each wallet by what it is; under 1 tez is a finding, a wallet the chain never saw holds nothing", async () => {
    expect(await checkBalances()).toEqual({ ok: true, findings: [] });
    balances.set("tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb", 420_000);
    balances.delete("tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP");
    const result = await checkBalances();
    expect(result.ok && result.findings).toEqual([
      {
        key: "balance:tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP",
        title: "Low balance — the admin wallet",
        text: "The admin wallet (tz1YQYn…dEsAP) holds under 1 tez.",
        detail: "It holds 0 tez, and every transaction it signs costs a network fee.",
        solved: "The admin wallet (tz1YQYn…dEsAP) holds 1 tez or more again.",
      },
      {
        key: "balance:tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb",
        title: "Low balance — the guardian and payout wallet",
        text: "The guardian and payout wallet (tz1cFy3…KkJwb) holds under 1 tez.",
        detail: "It holds 0.42 tez, and every transaction it signs costs a network fee.",
        solved: "The guardian and payout wallet (tz1cFy3…KkJwb) holds 1 tez or more again.",
      },
    ]);
  });
});

describe("royalties paid in objkt's wrapped tez", () => {
  test("a speck anyone could have sent is no alert", async () => {
    royalties.waiting = 9_999;
    expect(await checkBalances()).toEqual({ ok: true, findings: [] });
  });

  test("are a finding while the payout contract holds them, and its alert opens that contract's row", async () => {
    royalties.waiting = 1_250_000;
    const result = await checkBalances();
    expect(result.ok && result.findings).toEqual([
      {
        key: `royalties:${TEZOS_CONTRACTS.payout}`,
        title: "Royalties waiting",
        text: "The payout contract holds 1.25 oXTZ in royalties, to be sent on to the payout wallet.",
        detail: "oXTZ is objkt's wrapped tez, worth exactly its tez: its auctions and many of its offers pay in it.",
        solved: null,
      },
    ]);
    await runPeriodicChecks(db, T0);
    await runPeriodicChecks(db, at(10));
    const kept = memory.collections.admin_alerts as { severity: string; source: string; links: { href: string }[]; normalAt: Date | null; readAt: Date | null }[];
    expect(kept.map(({ severity, source, links }) => [severity, source, links[0]!.href])).toEqual([
      ["warning", "wallets", "/admin/nft?chain=tezos&focus=payout-contract"],
    ]);

    // Once they are sent on, "Royalties sent on" (the payout contract's own event) says so: no second message, and the
    // alert ends read.
    royalties.waiting = 0;
    await runPeriodicChecks(db, at(20));
    expect(sent.map((message) => message.title)).toEqual(["Royalties waiting"]);
    expect(kept[0]).toMatchObject({ normalAt: at(20), readAt: at(20) });
  });
});

describe("runPeriodicChecks", () => {
  test("runs at most every 10 minutes", async () => {
    await runPeriodicChecks(db, T0);
    expect(checks()!.runAt).toEqual(T0);
    await runPeriodicChecks(db, at(8));
    expect(checks()!.runAt).toEqual(T0);
    await runPeriodicChecks(db, at(10));
    expect(checks()!.runAt).toEqual(at(10));
  });

  test("a finding alerts on its second run, in its area's alert, and is remembered as alerted", async () => {
    results.registry = lockOff;
    balances.set("tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb", 1);
    await runPeriodicChecks(db, T0);
    expect(sent).toEqual([]);

    await runPeriodicChecks(db, at(10));
    const kept = (memory.collections.admin_alerts ?? []) as { _id: unknown; key: string; severity: string; source: string }[];
    expect(kept.map(({ key, severity, source }) => [key, severity, source])).toEqual([
      ["finding:registry:hussain.art:lock", "serious", "domains"],
      ["finding:balance:tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb", "warning", "wallets"],
    ]);
    // Each area's push and email open the alert it is about.
    expect(sent.map((message) => [message.title, message.url])).toEqual([
      ["Transfer lock off — hussain.art", `/admin/alerts?alert=${String(kept[0]!._id)}`],
      ["Low balance — the guardian and payout wallet", `/admin/alerts?alert=${String(kept[1]!._id)}`],
    ]);
    expect(checks()!.sources.registry!.findings[0]!.alertedAt).toBe(at(10).toISOString());

    await runPeriodicChecks(db, at(20));
    expect(sent).toHaveLength(2);
  });

  test("an alert that reached nobody is sent again next run", async () => {
    results.dns = { ok: true, findings: [{ key: "dns:hussain.art:MX", title: "DNS changed — hussain.art", text: "The mail servers of hussain.art changed.", solved: "The mail servers of hussain.art: correct again." }] };
    await runPeriodicChecks(db, T0);
    delivery.next = [{ reached: false, failed: true }];
    await runPeriodicChecks(db, at(10));
    expect(checks()!.sources.dns!.findings[0]!.alertedAt).toBeNull();
    await runPeriodicChecks(db, at(20));
    expect(sent.map((message) => message.title)).toEqual(["DNS changed — hussain.art", "DNS changed — hussain.art"]);
    expect(checks()!.sources.dns!.findings[0]!.alertedAt).toBe(at(20).toISOString());
  });

  test("a check that throws is a check that couldn't run, not a crash", async () => {
    results.web = new Error("no network");
    await runPeriodicChecks(db, T0);
    expect(checks()!.sources.web).toMatchObject({ uncheckedSince: T0.toISOString(), findings: [] });
    for (let minutes = 10; minutes <= 60; minutes += 10) await runPeriodicChecks(db, at(minutes));
    expect(sent.map((message) => message.lines)).toEqual([["The site's addresses and certificate couldn't be checked for an hour: no network"]]);
  });
});
