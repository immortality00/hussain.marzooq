import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Db } from "mongodb";
import { memory, memoryDb, resetMemoryDb } from "@/test/support/memory-db";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import type { SourceResult } from "@/lib/watch-findings";

// The checks every 10 minutes: balances under 1 XTZ, one alert per area (the domains; the wallets; the backup; the key; the sky), an alert
// only on a finding's second run, and one that reached nobody sent again on the next run.

const { results, sent, balances, royalties, delivery, outcome } = vi.hoisted(() => {
  type Mocked = "registry" | "dns" | "web" | "backup" | "keys" | "sky";
  const results = { registry: null, dns: null, web: null, backup: null, keys: null, sky: null } as Record<Mocked, SourceResult | Error | null>;
  return {
    results,
    sent: [] as { title: string; lines: string[]; url: string }[],
    balances: new Map<string, number>(),
    royalties: { waiting: 0 },
    delivery: { next: [] as { reached: boolean; failed: boolean }[] },
    outcome: (source: Mocked) => async () => {
      const result = results[source];
      if (result instanceof Error) throw result;
      return result ?? { ok: true, findings: [] };
    },
  };
});

vi.mock("@/lib/server/watch/domains", () => ({ checkRegistry: outcome("registry"), checkDns: outcome("dns"), checkWeb: outcome("web") }));
vi.mock("@/lib/server/watch/backup", () => ({ checkBackup: outcome("backup") }));
vi.mock("@/lib/server/watch/keys", () => ({ checkKeys: outcome("keys") }));
vi.mock("@/lib/server/watch/sky", () => ({ checkSky: outcome("sky") }));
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
const lockOff: SourceResult = { ok: true, findings: [{ key: "registry:hussain.art:lock", title: "hussain.art isn't locked", text: "Its transfer lock is off.", solved: { title: "hussain.art is locked again", text: "It can't be moved." } }] };

beforeEach(() => {
  resetMemoryDb();
  results.registry = results.dns = results.web = results.backup = results.keys = results.sky = null;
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
  test("names each wallet by what it is; under 1 XTZ is a finding, a wallet the chain never saw holds nothing", async () => {
    expect(await checkBalances()).toEqual({ ok: true, findings: [] });
    balances.set("tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb", 420_000);
    balances.delete("tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP");
    const result = await checkBalances();
    expect(result.ok && result.findings).toEqual([
      {
        key: "balance:tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP",
        title: "Your admin wallet is running low",
        text: "It holds 0 XTZ. Everything it signs has a small fee: a mint, a listing, an answer to an offer. Send it a few XTZ.",
        detail: "Its address: tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP",
        solved: { title: "Your admin wallet has enough again", text: "It holds 1 XTZ or more." },
      },
      {
        key: "balance:tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb",
        title: "Your guardian and payout wallet is running low",
        text: "It holds 0.42 XTZ. Without a few XTZ it can't pay the small fee to pause your sales in an emergency. Send it a few XTZ.",
        detail: "Its address: tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb",
        solved: { title: "Your guardian and payout wallet has enough again", text: "It holds 1 XTZ or more." },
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
        title: "1.25 oXTZ in royalties is waiting",
        text: "It came from a sale on objkt, paid in oXTZ (1 oXTZ is worth 1 XTZ). It goes to your payout wallet with the next thing you sign for an artwork, or now if you press Send in Collections → Contracts → Payout.",
        solved: null,
      },
    ]);
    await runPeriodicChecks(db, T0);
    await runPeriodicChecks(db, at(10));
    const kept = memory.collections.admin_alerts as { severity: string; source: string; links: { href: string }[]; normalAt: Date | null; readAt: Date | null }[];
    expect(kept.map(({ severity, source, links }) => [severity, source, links[0]!.href])).toEqual([
      ["warning", "wallets", "/admin/nft?chain=tezos&focus=payout-contract"],
    ]);

    // Once they are sent on, the payout contract's own event says they arrived: no second message, and the alert ends
    // read.
    royalties.waiting = 0;
    await runPeriodicChecks(db, at(20));
    expect(sent.map((message) => message.title)).toEqual(["1.25 oXTZ in royalties is waiting"]);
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
      ["hussain.art isn't locked", `/admin/alerts?alert=${String(kept[0]!._id)}`],
      ["Your guardian and payout wallet is running low", `/admin/alerts?alert=${String(kept[1]!._id)}`],
    ]);
    expect(checks()!.sources.registry!.findings[0]!.alertedAt).toBe(at(10).toISOString());

    await runPeriodicChecks(db, at(20));
    expect(sent).toHaveLength(2);
  });

  test("a missing backup is an alert of the watch's own, and ends once a copy is there", async () => {
    results.backup = { ok: true, findings: [{ key: "backup:daily", title: "Last night's backup is missing", text: "Nothing is lost.", solved: { title: "Your site is backed up again", text: "A new copy of its data is saved." } }] };
    await runPeriodicChecks(db, T0);
    await runPeriodicChecks(db, at(10));
    results.backup = null;
    await runPeriodicChecks(db, at(20));
    const [kept] = memory.collections.admin_alerts as { _id: unknown; severity: string; source: string; normalAt: Date | null }[];
    expect(kept).toMatchObject({ severity: "warning", source: "watch", normalAt: at(20) });
    expect(sent.map(({ title, url }) => [title, url])).toEqual([
      ["Last night's backup is missing", `/admin/alerts?alert=${String(kept!._id)}`],
      ["Your site is backed up again", `/admin/alerts?alert=${String(kept!._id)}`],
    ]);
  });

  test("an alert that reached nobody is sent again next run", async () => {
    results.dns = { ok: true, findings: [{ key: "dns:hussain.art:MX", title: "hussain.art's mail servers changed", text: "Mail may not reach you.", solved: { title: "hussain.art's mail servers are right again", text: "Nothing to do." } }] };
    await runPeriodicChecks(db, T0);
    delivery.next = [{ reached: false, failed: true }];
    await runPeriodicChecks(db, at(10));
    expect(checks()!.sources.dns!.findings[0]!.alertedAt).toBeNull();
    await runPeriodicChecks(db, at(20));
    expect(sent.map((message) => message.title)).toEqual(["hussain.art's mail servers changed", "hussain.art's mail servers changed"]);
    expect(checks()!.sources.dns!.findings[0]!.alertedAt).toBe(at(20).toISOString());
  });

  test("a check that throws is a check that couldn't run, not a crash", async () => {
    results.web = new Error("no network");
    await runPeriodicChecks(db, T0);
    expect(checks()!.sources.web).toMatchObject({ uncheckedSince: T0.toISOString(), findings: [] });
    for (let minutes = 10; minutes <= 60; minutes += 10) await runPeriodicChecks(db, at(minutes));
    expect(sent.map(({ title, lines }) => [title, lines])).toEqual([
      ["Can't check your site's addresses", ["It hasn't worked for an hour: no network. The site keeps trying and tells you when it works again."]],
    ]);
  });
});
