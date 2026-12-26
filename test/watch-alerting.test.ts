import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Db } from "mongodb";
import { memory, memoryDb, resetMemoryDb } from "@/test/support/memory-db";
import { alertsAddress, keepChecksBack, keepChecksStopped, keepContractAlert, keepFindings } from "@/lib/server/watch/alerting";
import { actOnAlert } from "@/lib/server/alerts/actions";
import { updateSource, type Finding, type SourceUpdate } from "@/lib/watch-findings";

// What the watch finds, kept on the Alerts screen before it is sent: each finding its own alert, a contract operation
// once, the contract checks stopping and working again — and the push and email open the alert itself.

const db = memoryDb as unknown as Db;
const T0 = new Date("2026-12-03T10:00:00Z");
const minutes = (n: number) => new Date(T0.getTime() + n * 60_000);
type Doc = {
  _id: { toString(): string };
  key: string;
  severity: string;
  state: string;
  normalAt: Date | null;
  links: { href: string }[];
  title: string;
  body: string;
  lines: string[];
};
const docs = () => (memory.collections.admin_alerts ?? []) as unknown as Doc[];

const lockOff = {
  key: "registry:hussain.art:lock",
  title: "hussain.art isn't locked",
  text: "Its transfer lock is off.",
  detail: "The registry says so.",
  solved: { title: "hussain.art is locked again", text: "It can't be moved." },
};
const expiring = { key: "registry:hussain.art:expiry", title: "Renew hussain.art", text: "It ends soon.", solved: { title: "It is renewed", text: "Nothing to do." } };

/** A source's update after the finding has been seen on two runs in a row (raised), from the real rules. */
function raisedUpdate(findings: Finding[] = [lockOff, expiring]): SourceUpdate {
  const first = updateSource(undefined, { ok: true, findings }, T0);
  return updateSource(first.state, { ok: true, findings }, minutes(10));
}

beforeEach(() => {
  resetMemoryDb();
  memory.unique.admin_alerts = ["openKey"];
});

describe("findings", () => {
  test("each raised finding is its own alert, serious or to look at, with where to look it up", async () => {
    const { ids } = await keepFindings(db, "registry", raisedUpdate(), minutes(10));
    expect(docs().map((doc) => [doc.key, doc.severity])).toEqual([
      ["finding:registry:hussain.art:lock", "serious"],
      ["finding:registry:hussain.art:expiry", "warning"],
    ]);
    expect(docs()[0]!.links[0]!.href).toContain("lookup.icann.org");
    // What the check saw shows once the alert is opened, not in its line.
    expect(docs()[0]).toMatchObject({ body: "Its transfer lock is off.", lines: ["Its transfer lock is off.", "The registry says so."] });
    expect(ids).toEqual(docs().map((doc) => String(doc._id)));
    expect(alertsAddress(ids, "/admin/dashboard")).toBe("/admin/alerts");
    expect(alertsAddress(ids.slice(0, 1), "/admin/dashboard")).toBe(`/admin/alerts?alert=${ids[0]}`);
    expect(alertsAddress([], "/admin/dashboard")).toBe("/admin/dashboard");
  });

  test("a day on, the reminder of an alert he archived while it stood is dropped from the message", async () => {
    const raised = raisedUpdate([lockOff]);
    await keepFindings(db, "registry", raised, minutes(10));
    await actOnAlert(db, docs()[0]!._id as never, { action: "archive", note: "My change.", by: "Mac" }, minutes(20));

    const day = updateSource(raised.state, { ok: true, findings: [lockOff] }, minutes(10 + 24 * 60));
    expect(day.reminded).toHaveLength(1);
    const kept = await keepFindings(db, "registry", day, minutes(10 + 24 * 60));
    expect(kept.update.reminded).toEqual([]);
    expect(kept.ids).toEqual([]);
    expect(docs()).toHaveLength(1);
  });

  test("ended: every alert stays open, marked so, until he archives it", async () => {
    const raised = raisedUpdate();
    await keepFindings(db, "registry", raised, minutes(10));
    const gone = updateSource(raised.state, { ok: true, findings: [] }, minutes(20));
    const { ids } = await keepFindings(db, "registry", gone, minutes(20));
    expect(ids).toHaveLength(2);
    expect(docs().map((doc) => [doc.state, doc.normalAt])).toEqual([
      ["open", minutes(20)],
      ["open", minutes(20)],
    ]);
  });

  test("a check that can't run for an hour is one alert to look at, which ends when it runs again", async () => {
    let state = updateSource(undefined, { ok: false, error: "RDAP answered 503." }, T0).state;
    const late = updateSource(state, { ok: false, error: "RDAP answered 503." }, minutes(61));
    state = late.state;
    await keepFindings(db, "registry", late, minutes(61));
    expect(docs()[0]).toMatchObject({ key: "checks:registry", severity: "warning", state: "open", title: "Can't check who holds your domains" });
    const back = updateSource(state, { ok: true, findings: [] }, minutes(71));
    await keepFindings(db, "registry", back, minutes(71));
    expect(docs()[0]).toMatchObject({ state: "open", normalAt: minutes(71) });
  });
});

describe("contracts", () => {
  const entry = {
    key: "op:oo1",
    message: {
      title: "Vote for a new payout wallet",
      body: "Your admin wallet voted.",
      lines: ["Your admin wallet voted."],
      links: [{ lead: "The operation on TzKT:", href: "https://shadownet.tzkt.io/oo1" }],
      url: "/admin/nft?chain=tezos&focus=payout",
    },
  };

  test("an operation is kept once, and its push opens it", async () => {
    const message = await keepContractAlert(db, entry, "serious", T0);
    expect(message.url).toBe(`/admin/alerts?alert=${String(docs()[0]!._id)}`);
    expect(docs()[0]!.links).toEqual([
      { label: "Open on the Collections page", href: "/admin/nft?chain=tezos&focus=payout" },
      { label: "The operation on TzKT", href: "https://shadownet.tzkt.io/oo1" },
    ]);
    expect((await keepContractAlert(db, entry, "serious", minutes(2))).url).toBe(message.url);
    expect(docs()).toHaveLength(1);
    expect(docs()[0]).not.toHaveProperty("url");
  });

  test("checks that stopped are one alert to look at, which ends when they work again", async () => {
    const stopped = await keepChecksStopped(db, { title: "Can't read your contracts now", body: "B.", lines: ["L."], url: "/admin/alerts" }, T0);
    const back = await keepChecksBack(db, { title: "Your contracts can be read again", body: "B.", lines: ["L."], url: "/admin/alerts" }, minutes(70));
    expect(back.url).toBe(stopped.url);
    expect(docs()[0]).toMatchObject({ key: "watch:contracts", severity: "warning", state: "open", normalAt: minutes(70) });
  });

  test("a record that fails to save never stops the alert: it goes with its own page", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    memory.failWritesTo.add("admin_alerts");
    const message = await keepContractAlert(db, entry, "serious", T0);
    expect(message.url).toBe("/admin/nft?chain=tezos&focus=payout");
  });
});
