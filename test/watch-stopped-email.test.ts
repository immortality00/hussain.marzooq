import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Db } from "mongodb";

// Once the watch stops, nothing on the site can say so: one email waits at Resend, an hour ahead, and every working run
// moves it. What must hold: it is moved, never multiplied; only a run that works moves it; and when it did go out, he is
// told how it ended.

const { resend, sent, run } = vi.hoisted(() => {
  type Answer = { data: Record<string, unknown> | null; error: { statusCode: number | null; name: string; message: string } | null };
  return {
    resend: {
      send: vi.fn<(email: Record<string, unknown>) => Promise<Answer>>(),
      update: vi.fn<(change: { id: string; scheduledAt: string }) => Promise<Answer>>(),
      get: vi.fn<(id: string) => Promise<Answer>>(),
    },
    sent: [] as { title: string; body: string; url: string }[],
    run: { contracts: vi.fn(async () => {}), checks: vi.fn(async () => {}) },
  };
});

vi.mock("resend", () => ({
  Resend: class {
    emails = resend;
  },
}));
vi.mock("@/lib/server/watch/deliver", () => ({
  deliverWatchAlert: async (message: { title: string; body: string; url: string }) => {
    sent.push(message);
    return { reached: true, failed: false };
  },
}));
vi.mock("@/lib/server/watch/contracts", () => ({ checkContracts: run.contracts }));
vi.mock("@/lib/server/watch/checks", () => ({ runPeriodicChecks: run.checks }));
vi.mock("@/lib/server/watch/site", () => ({ runSiteUpkeep: async () => {} }));
vi.mock("@/lib/server/db", async () => ({ getDb: async () => (await import("@/test/support/memory-db")).memoryDb }));

import { memory, memoryDb, resetMemoryDb } from "@/test/support/memory-db";
import { runWatch } from "@/lib/server/watch/run";
import { holdStoppedEmail } from "@/lib/server/watch/stopped-email";

const db = memoryDb as unknown as Db;
const T0 = new Date("2026-12-26T10:00:00Z");
const at = (minutes: number) => new Date(T0.getTime() + minutes * 60_000);
const ok = (data: Record<string, unknown>) => ({ data, error: null });
const no = (statusCode: number | null, message: string) => ({ data: null, error: { statusCode, name: "error", message } });
const held = () => memory.collections.watch_state?.find((doc) => doc._id === "stopped-email");
const alerts = () => (memory.collections.admin_alerts ?? []) as unknown as { _id: unknown; title: string; severity: string; source: string }[];

beforeEach(() => {
  resetMemoryDb();
  sent.length = 0;
  for (const call of Object.values(resend)) call.mockReset();
  run.contracts.mockReset().mockResolvedValue(undefined);
  run.checks.mockReset().mockResolvedValue(undefined);
  let count = 0;
  resend.send.mockImplementation(async () => ok({ id: `email-${(count += 1)}` }));
  resend.update.mockImplementation(async ({ id }) => ok({ id }));
  resend.get.mockResolvedValue(no(null, "Unable to fetch data."));
  vi.stubEnv("NOTIFICATION_EMAIL", "owner@example.com");
  vi.stubEnv("RESEND_DOMAIN", "hussain.art");
  vi.stubEnv("RESEND_AUDIENCE_KEY", "re_full_access");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("while the watch runs", () => {
  test("the first run puts the email at Resend, an hour ahead, to hussain@", async () => {
    await holdStoppedEmail(db, T0);
    expect(resend.send).toHaveBeenCalledTimes(1);
    expect(resend.send.mock.calls[0]![0]).toMatchObject({
      from: "Hussain.Art <hussain@hussain.art>",
      to: "hussain@hussain.art",
      subject: "Your site's checks have stopped",
      scheduledAt: at(60).toISOString(),
    });
    expect(held()).toMatchObject({ emailId: "email-1", movedAt: T0 });
  });

  test("a whole day of runs moves that one email, every 10 minutes, and never sends another", async () => {
    for (let minutes = 0; minutes <= 24 * 60; minutes += 2) await holdStoppedEmail(db, at(minutes));
    expect(resend.send).toHaveBeenCalledTimes(1);
    expect(resend.update).toHaveBeenCalledTimes(144);
    // Always ahead of the next run by far more than a run takes.
    expect(resend.update.mock.calls.at(-1)![0]).toEqual({ id: "email-1", scheduledAt: at(25 * 60).toISOString() });
    expect(sent).toEqual([]);
  });

  test("while Resend doesn't answer, each run tries again and no second email is made", async () => {
    await holdStoppedEmail(db, T0);
    resend.update.mockResolvedValue(no(null, "Unable to fetch data."));
    await expect(holdStoppedEmail(db, at(10))).rejects.toThrow("Unable to fetch data.");
    await expect(holdStoppedEmail(db, at(12))).rejects.toThrow("Unable to fetch data.");
    expect(resend.send).toHaveBeenCalledTimes(1);
    resend.update.mockResolvedValue(ok({ id: "email-1" }));
    await holdStoppedEmail(db, at(14));
    expect(held()).toMatchObject({ emailId: "email-1", movedAt: at(14) });
    expect(sent).toEqual([]);
  });

  test("one Resend won't move but still holds is never doubled", async () => {
    await holdStoppedEmail(db, T0);
    resend.update.mockResolvedValue(no(422, "scheduled_at is invalid"));
    resend.get.mockResolvedValue(ok({ last_event: "scheduled" }));
    for (let minutes = 10; minutes <= 60; minutes += 2) await expect(holdStoppedEmail(db, at(minutes))).rejects.toThrow("scheduled_at is invalid");
    expect(resend.send).toHaveBeenCalledTimes(1);
  });

  test("one he canceled in Resend, or that Resend doesn't know, is replaced with nothing said", async () => {
    await holdStoppedEmail(db, T0);
    resend.update.mockResolvedValue(no(422, "You can not edit an email that is not scheduled"));
    resend.get.mockResolvedValue(ok({ last_event: "canceled" }));
    await holdStoppedEmail(db, at(10));
    resend.update.mockResolvedValue(no(404, "Email not found"));
    resend.get.mockResolvedValue(no(404, "Email not found"));
    await holdStoppedEmail(db, at(20));
    expect(resend.send).toHaveBeenCalledTimes(3);
    expect(held()).toMatchObject({ emailId: "email-3", movedAt: at(20) });
    expect(sent).toEqual([]);
  });

  test.each([
    ["alert emails are off", "NOTIFICATION_EMAIL"],
    ["no key may move an email", "RESEND_AUDIENCE_KEY"],
  ])("nothing is asked of Resend when %s", async (_name, variable) => {
    vi.stubEnv(variable, "");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await holdStoppedEmail(db, T0);
    expect(resend.send).not.toHaveBeenCalled();
    expect(held()).toBeUndefined();
  });
});

describe("after it went out", () => {
  beforeEach(async () => {
    await holdStoppedEmail(db, T0);
    resend.update.mockResolvedValue(no(422, "You can not edit an email that is not scheduled"));
    resend.get.mockResolvedValue(ok({ last_event: "delivered" }));
  });

  test("the first run that works says since when, on the Alerts screen too, and a new one waits", async () => {
    await holdStoppedEmail(db, at(200));
    expect(resend.send.mock.calls[1]![0]).toMatchObject({ scheduledAt: at(260).toISOString() });
    expect(held()).toMatchObject({ emailId: "email-2", movedAt: at(200) });
    expect(sent.map(({ title, body }) => [title, body])).toEqual([
      ["Your site's checks work again", "They had stopped around 26 Dec 2026, 14:00 Dubai time. What happened since reaches you now."],
    ]);
    expect(alerts().map(({ title, severity, source }) => [title, severity, source])).toEqual([["Your site's checks work again", "news", "watch"]]);
    expect(sent[0]!.url).toBe(`/admin/alerts?alert=${String(alerts()[0]!._id)}`);
  });

  test("when the checks ran all along and Resend didn't answer, it says the email was a mistake", async () => {
    for (const call of [resend.update, resend.get]) call.mockResolvedValue(no(503, "Service unavailable"));
    for (let minutes = 10; minutes <= 70; minutes += 2) await holdStoppedEmail(db, at(minutes)).catch(() => {});
    resend.update.mockResolvedValue(no(422, "You can not edit an email that is not scheduled"));
    resend.get.mockResolvedValue(ok({ last_event: "delivered" }));
    await holdStoppedEmail(db, at(72));
    expect(sent.map(({ title, body }) => [title, body])).toEqual([
      ["Your site's checks never stopped", "The email that said so went out by mistake: Resend, which sends your emails, didn't answer the site for an hour."],
    ]);
  });
});

describe("runWatch", () => {
  test("moves it after a run that worked, not after one whose checks broke", async () => {
    await runWatch(T0);
    expect(resend.send).toHaveBeenCalledTimes(1);
    run.contracts.mockRejectedValue(new Error("a bug"));
    await runWatch(at(10));
    run.contracts.mockResolvedValue(undefined);
    run.checks.mockRejectedValue(new Error("another"));
    await runWatch(at(20));
    expect(resend.update).not.toHaveBeenCalled();
    run.checks.mockResolvedValue(undefined);
    await runWatch(at(30));
    expect(resend.update).toHaveBeenCalledTimes(1);
  });

  test("Resend not answering never breaks the run", async () => {
    resend.send.mockResolvedValue(no(500, "Internal error"));
    await expect(runWatch(T0)).resolves.toBeUndefined();
    expect(held()).toBeUndefined();
    expect(memory.collections.watch_state!.find((doc) => doc._id === "lease")).toMatchObject({ until: new Date(0) });
  });
});
