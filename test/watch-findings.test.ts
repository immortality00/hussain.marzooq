import { describe, expect, test } from "vitest";
import { findingsMessage, uncheckedWords, updateSource, type Finding, type SourceState } from "@/lib/watch-findings";
import { watchStatusOf, type ChecksWatchDoc, type ContractsWatchDoc } from "@/lib/server/watch/state";

// The domain and balance checks' memory: a finding alerts on its second run in a row, is reminded daily, says when
// it's gone; a check that can't run alerts after an hour. And how the watch itself is doing.

const T0 = new Date("2026-12-02T10:00:00Z");
const at = (minutes: number) => new Date(T0.getTime() + minutes * 60_000);
const lock: Finding = {
  key: "registry:hussain.art:lock",
  title: "hussain.art isn't locked",
  text: "Turn the lock on in your get.art account.",
  solved: { title: "hussain.art is locked again", text: "It can't be moved to another company." },
};
const dkim: Finding = {
  key: "dns:resend._domainkey.hussain.art:TXT",
  title: "The signature of your site's emails changed",
  text: "Your alerts may land in Junk.",
  detail: "The record now says: nothing.",
  solved: { title: "The signature of your site's emails is right again", text: "Nothing to do." },
};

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
    expect(findingsMessage([{ subject: "your domains' records", update: run(undefined, [lock], 0) }], "/admin/dashboard")).toBeNull();
  });

  test("one new problem is the title; other news follows, and what the check saw is for the email", () => {
    const dns = run(run(undefined, [dkim], 0).state, [dkim], 10);
    const registry = run(run(run(undefined, [lock], 0).state, [lock], 10).state, [], 20);
    const message = findingsMessage(
      [
        { subject: "your domains' records", update: dns },
        { subject: "who holds your domains", update: registry },
      ],
      "/admin/dashboard"
    )!;
    expect(message.title).toBe("The signature of your site's emails changed");
    expect(message.lines).toEqual([
      "Your alerts may land in Junk.",
      "The record now says: nothing.",
      "hussain.art is locked again. It can't be moved to another company.",
    ]);
    // The phone gets every sentence, not only the first.
    expect(message.body).toBe("Your alerts may land in Junk. hussain.art is locked again. It can't be moved to another company.");
    expect(message.url).toBe("/admin/dashboard");
  });

  test("a problem that ended says what is true again, under its own name", () => {
    const ended = (findings: Finding[]) =>
      findingsMessage([{ subject: "x", update: run(run(run(undefined, findings, 0).state, findings, 10).state, [], 20) }], "/")!;
    expect(ended([lock])).toMatchObject({ title: "hussain.art is locked again", body: "It can't be moved to another company." });
    expect(ended([lock, dkim])).toMatchObject({
      title: "2 problems solved",
      lines: [
        "hussain.art is locked again. It can't be moved to another company.",
        "The signature of your site's emails is right again. Nothing to do.",
      ],
    });
  });

  test("a day on, the same message comes back as a reminder", () => {
    const alerted = run(run(undefined, [lock], 0).state, [lock], 10).state;
    expect(findingsMessage([{ subject: "x", update: run(alerted, [lock], 10 + 24 * 60) }], "/")!).toMatchObject({
      title: "Reminder: hussain.art isn't locked",
      body: "Turn the lock on in your get.art account.",
    });
  });

  test("a finding another message tells the end of ends without one of its own", () => {
    const waiting: Finding = { key: "royalties:x", title: "0.5 oXTZ in royalties is waiting", text: "It came from a sale on objkt.", solved: null };
    const update = run(run(run(undefined, [waiting], 0).state, [waiting], 10).state, [], 20);
    expect(update.cleared.map((finding) => finding.key)).toEqual(["royalties:x"]);
    expect(findingsMessage([{ subject: "x", update }], "/")).toBeNull();
  });

  test("a finding an earlier version of the site kept still says it is solved", () => {
    const old = { key: lock.key, title: "Transfer lock off — hussain.art", text: "x", since: T0.toISOString(), runs: 5, alertedAt: T0.toISOString() };
    const said = (solved?: string) => {
      const kept = { ...old, ...(solved ? { solved } : {}) } as unknown as SourceState["findings"][number];
      return findingsMessage([{ subject: "x", update: run({ findings: [kept], uncheckedSince: null, uncheckedAlertedAt: null }, [], 20) }], "/")!;
    };
    expect(said()).toMatchObject({ title: "Solved: Transfer lock off — hussain.art", body: "It is right again." });
    expect(said("The lock is on again.")).toMatchObject({ title: "Solved: Transfer lock off — hussain.art", body: "The lock is on again." });
  });

  test("several problems, a stopped check, and good news each get their own title", () => {
    const two = run(run(undefined, [lock, dkim], 0).state, [lock, dkim], 10);
    expect(findingsMessage([{ subject: "x", update: two }], "/")!).toMatchObject({
      title: "2 problems found",
      body: "hussain.art isn't locked. Turn the lock on in your get.art account. The signature of your site's emails changed. Your alerts may land in Junk.",
    });
    const stopped = run({ findings: [], uncheckedSince: T0.toISOString(), uncheckedAlertedAt: null }, new Error("no answer"), 60);
    const message = findingsMessage([{ subject: "your wallets' balances", update: stopped }], "/admin/nft")!;
    expect(message.title).toBe("Can't check your wallets' balances");
    expect(message.lines).toEqual(["It hasn't worked for an hour: no answer. The site keeps trying and tells you when it works again."]);
    const back = run(stopped.state, [], 70);
    expect(findingsMessage([{ subject: "your wallets' balances", update: back }], "/admin/nft")!).toMatchObject({
      title: "A check works again",
      lines: ["The site can check your wallets' balances as usual."],
    });
  });

  test("a network error says no answer; a service's own answer is kept", () => {
    expect(uncheckedWords("your domains' records", "fetch failed").text).toContain("for an hour: no answer.");
    expect(uncheckedWords("your domains' records", "The operation was aborted due to timeout").text).toContain("for an hour: no answer.");
    expect(uncheckedWords("your domains' records", "TzKT answered 502.").text).toContain("for an hour: TzKT answered 502. The site");
  });
});

describe("how the watch is doing", () => {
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
    });
    expect(watchStatusOf(contracts(at(-2)), checks(at(-31)), T0)).toEqual({
      state: "attention",
      contractsStoppedAt: null,
      checksStoppedAt: at(-31).toISOString(),
    });
  });
});
