import { describe, expect, test } from "vitest";
import { findingsMessage, updateSource, type Finding, type SourceState } from "@/lib/watch-findings";
import { watchStatusOf, type ChecksWatchDoc, type ContractsWatchDoc } from "@/lib/server/watch/state";

// The domain and balance checks' memory: a finding alerts on its second run in a row, is reminded daily, says when
// it's gone; a check that can't run alerts after an hour. And the dashboard line built from it.

const T0 = new Date("2026-12-02T10:00:00Z");
const at = (minutes: number) => new Date(T0.getTime() + minutes * 60_000);
const lock: Finding = { key: "registry:hussain.art:lock", title: "Transfer lock off — hussain.art", text: "hussain.art's transfer lock is off.", solved: "hussain.art's transfer lock is on again." };
const dkim: Finding = { key: "dns:resend._domainkey.hussain.art:TXT", title: "DNS changed", text: "Resend's signing key changed.", detail: "Now: nothing.", solved: "Resend's signing key: correct again." };

function run(previous: SourceState | undefined, findings: Finding[] | Error, minutes: number) {
  return updateSource(previous, findings instanceof Error ? { ok: false, error: findings.message } : { ok: true, findings }, at(minutes));
}

describe("updateSource", () => {
  test("one odd answer is not an alert; the second in a row is", () => {
    const first = run(undefined, [lock], 0);
    expect(first.raised).toEqual([]);
    expect(first.state.findings[0]).toMatchObject({ key: lock.key, runs: 1, alertedAt: null });

    const second = run(first.state, [lock], 10);
    expect(second.raised.map((finding) => finding.key)).toEqual([lock.key]);
    expect(second.state.findings[0]).toMatchObject({ runs: 2, alertedAt: at(10).toISOString(), since: T0.toISOString() });

    expect(run(second.state, [lock], 20).raised).toEqual([]);
  });

  test("a finding gone before its second run is dropped silently", () => {
    const first = run(undefined, [lock], 0);
    const second = run(first.state, [], 10);
    expect(second.cleared).toEqual([]);
    expect(second.state.findings).toEqual([]);
  });

  test("a standing problem is reminded every 24 hours, and its end is told", () => {
    let state = run(run(undefined, [lock], 0).state, [lock], 10).state;
    for (let minutes = 20; minutes < 10 + 24 * 60; minutes += 10) {
      const update = run(state, [lock], minutes);
      expect(update.reminded).toEqual([]);
      state = update.state;
    }
    const reminder = run(state, [lock], 10 + 24 * 60);
    expect(reminder.reminded.map((finding) => finding.key)).toEqual([lock.key]);

    const gone = run(reminder.state, [], 20 + 24 * 60);
    expect(gone.cleared.map((finding) => finding.key)).toEqual([lock.key]);
    expect(gone.state.findings).toEqual([]);
  });

  test("a check that can't run keeps its findings and alerts after an hour, then daily, then says it's back", () => {
    const standing = run(run(undefined, [lock], 0).state, [lock], 10).state;
    let state = standing;
    for (let minutes = 20; minutes < 80; minutes += 10) {
      const update = run(state, new Error("rdap.centralnic.com answered 503"), minutes);
      expect(update.unchecked).toBeNull();
      expect(update.state.findings).toEqual(standing.findings);
      state = update.state;
    }
    const alerted = run(state, new Error("rdap.centralnic.com answered 503"), 80);
    expect(alerted.unchecked).toBe("rdap.centralnic.com answered 503");
    expect(run(alerted.state, new Error("x"), 90).unchecked).toBeNull();
    expect(run(alerted.state, new Error("still"), 80 + 24 * 60).unchecked).toBe("still");

    const back = run(alerted.state, [lock], 90);
    expect(back.recovered).toBe(true);
    expect(back.raised).toEqual([]);
    expect(back.state).toMatchObject({ uncheckedSince: null, uncheckedAlertedAt: null });
  });

  test("when the alert reached nobody, the unmarked state raises it again next run", () => {
    const second = run(run(undefined, [lock], 0).state, [lock], 10);
    expect(second.unmarked.findings[0]).toMatchObject({ runs: 2, alertedAt: null });
    expect(run(second.unmarked, [lock], 20).raised.map((finding) => finding.key)).toEqual([lock.key]);
  });
});

describe("findingsMessage", () => {
  test("nothing new: no alert", () => {
    expect(findingsMessage([{ label: "The domains' DNS records", update: run(undefined, [lock], 0) }], "/admin/dashboard")).toBeNull();
  });

  test("one new problem is the title; details and other news follow", () => {
    const dns = run(run(undefined, [dkim], 0).state, [dkim], 10);
    const registry = run(run(run(undefined, [lock], 0).state, [lock], 10).state, [], 20);
    const message = findingsMessage(
      [
        { label: "The domains' DNS records", update: dns },
        { label: "The domains' registry records", update: registry },
      ],
      "/admin/dashboard"
    )!;
    expect(message.title).toBe("DNS changed");
    expect(message.lines).toEqual(["Resend's signing key changed. Now: nothing.", "hussain.art's transfer lock is on again."]);
    // The phone gets all of it, not only the first line.
    expect(message.body).toBe("Resend's signing key changed. Now: nothing. hussain.art's transfer lock is on again.");
    expect(message.url).toBe("/admin/dashboard");
  });

  test("a problem that ended says what is true again, under its own name", () => {
    const ended = (findings: Finding[]) =>
      findingsMessage([{ label: "x", update: run(run(run(undefined, findings, 0).state, findings, 10).state, [], 20) }], "/")!;
    expect(ended([lock])).toMatchObject({ title: "Solved — Transfer lock off — hussain.art", body: "hussain.art's transfer lock is on again." });
    expect(ended([lock, dkim])).toMatchObject({
      title: "2 problems solved",
      lines: ["hussain.art's transfer lock is on again.", "Resend's signing key: correct again."],
    });
  });

  test("a finding another message tells the end of ends without one of its own", () => {
    const waiting: Finding = { key: "royalties:x", title: "Royalties waiting", text: "0.5 oXTZ waits.", solved: null };
    const update = run(run(run(undefined, [waiting], 0).state, [waiting], 10).state, [], 20);
    expect(update.cleared.map((finding) => finding.key)).toEqual(["royalties:x"]);
    expect(findingsMessage([{ label: "x", update }], "/")).toBeNull();
  });

  test("a finding kept before it had that sentence still says it is solved", () => {
    const old = { key: lock.key, title: lock.title, text: lock.text, since: T0.toISOString(), runs: 5, alertedAt: T0.toISOString() };
    const update = run({ findings: [old as SourceState["findings"][number]], uncheckedSince: null, uncheckedAlertedAt: null }, [], 20);
    expect(findingsMessage([{ label: "x", update }], "/")!.lines).toEqual(["“Transfer lock off — hussain.art” is solved."]);
  });

  test("several problems, a stopped check, and good news each get their own title", () => {
    const two = run(run(undefined, [lock, dkim], 0).state, [lock, dkim], 10);
    expect(findingsMessage([{ label: "x", update: two }], "/")!).toMatchObject({
      title: "2 problems found",
      body: "hussain.art's transfer lock is off. Resend's signing key changed. Now: nothing.",
    });
    const stopped = run({ findings: [], uncheckedSince: T0.toISOString(), uncheckedAlertedAt: null }, new Error("no answer"), 60);
    const message = findingsMessage([{ label: "The wallets' balances", update: stopped }], "/admin/nft")!;
    expect(message.title).toBe("Checks stopped");
    expect(message.lines).toEqual(["The wallets' balances couldn't be checked for an hour: no answer"]);
    const back = run(stopped.state, [], 70);
    expect(findingsMessage([{ label: "The wallets' balances", update: back }], "/admin/nft")!).toMatchObject({
      title: "Checks work again",
      lines: ["The wallets' balances can be checked again."],
    });
  });
});

describe("the dashboard's watch line", () => {
  const contracts = (checkedAt: Date): ContractsWatchDoc => ({
    _id: "contracts:shadownet:x",
    cursor: 1,
    checkedAt,
    failingSince: null,
    failingAlerted: false,
    retry: null,
  });
  const checks = (runAt: Date, sources: ChecksWatchDoc["sources"] = {}): ChecksWatchDoc => ({ _id: "checks", runAt, sources });

  test("before the first run, while all is well, and after a stop", () => {
    expect(watchStatusOf(null, null, T0)).toEqual({ state: "unchecked" });
    expect(watchStatusOf(contracts(at(-2)), checks(at(-8)), T0)).toEqual({ state: "ok" });
    expect(watchStatusOf(contracts(at(-16)), checks(at(-8)), T0)).toEqual({
      state: "attention",
      contractsStoppedAt: at(-16).toISOString(),
      checksStoppedAt: null,
      problems: [],
    });
  });

  test("lists the problems that were alerted, not the ones seen once, and doesn't change between runs", () => {
    const seenOnce = run(undefined, [dkim], 0).state;
    const alerted = run(run(undefined, [lock], 0).state, [lock], 10).state;
    const stopped = { findings: [], uncheckedSince: T0.toISOString(), uncheckedAlertedAt: at(60).toISOString() };
    const status = watchStatusOf(contracts(at(-1)), checks(at(-5), { dns: seenOnce, registry: alerted, balances: stopped }), T0);
    expect(status).toEqual({
      state: "attention",
      contractsStoppedAt: null,
      checksStoppedAt: null,
      problems: ["hussain.art's transfer lock is off.", "The wallets' balances can't be checked."],
    });
    expect(watchStatusOf(contracts(at(1)), checks(at(5), { dns: seenOnce, registry: alerted, balances: stopped }), at(6))).toEqual(status);
  });
});
