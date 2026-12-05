import { beforeEach, describe, expect, test } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { memory, memoryDb, resetMemoryDb } from "@/test/support/memory-db";
import { actOnAlert, actOnAlerts, unreadAlert, unreadAlerts, viewAlert, viewAllNews } from "@/lib/server/alerts/actions";
import { loadAdminAlerts } from "@/lib/server/alerts/read";
import { clearAlert, raiseAlert, recordChange, remindAlert, type AlertInput } from "@/lib/server/alerts/records";

// The alerts' records: one per problem while it is open (found again, it adds to that one), nothing archived but by
// him, every alert unread until he opens it (and again once it is seen again or goes back to normal), and every answer
// kept with its device and note.

const db = memoryDb as unknown as Db;
const T0 = new Date("2026-12-03T10:00:00Z");
const minutes = (n: number) => new Date(T0.getTime() + n * 60_000);

const input = (key: string, severity: AlertInput["severity"] = "serious"): AlertInput => ({
  key,
  severity,
  source: "domains",
  title: `Title ${key}`,
  body: "Body.",
  lines: ["Line."],
  links: [],
});

type Doc = {
  _id: ObjectId;
  key: string;
  openKey?: string;
  state: string;
  repeats: number;
  normalAt: Date | null;
  readAt?: Date | null;
  steps: { kind: string; by: string | null; note: string | null }[];
};
const docs = () => (memory.collections.admin_alerts ?? []) as unknown as Doc[];
const steps = (index = 0) => docs()[index]!.steps.map((step) => step.kind);

beforeEach(() => {
  resetMemoryDb();
  memory.unique.admin_alerts = ["openKey"];
});

describe("raising", () => {
  test("a new problem is a new open alert", async () => {
    const first = await raiseAlert(db, input("finding:dns:hussain.art:MX"), T0);
    expect(first.fresh).toBe(true);
    expect(docs()[0]).toMatchObject({ key: "finding:dns:hussain.art:MX", openKey: "finding:dns:hussain.art:MX", state: "open", repeats: 0 });
    expect(steps()).toEqual(["found"]);
  });

  test("found again while open, it adds to the same alert — not twice within an hour, unless it had gone back to normal", async () => {
    const { id } = await raiseAlert(db, input("k"), T0);
    expect((await raiseAlert(db, input("k"), minutes(10))).id).toBe(id);
    expect(steps()).toEqual(["found"]);
    await raiseAlert(db, input("k"), minutes(61));
    expect(steps()).toEqual(["found", "again"]);
    expect(docs()[0]!.repeats).toBe(1);

    await clearAlert(db, "k", minutes(70));
    await raiseAlert(db, input("k"), minutes(75));
    expect(steps()).toEqual(["found", "again", "normal", "again"]);
    expect(docs()[0]!.normalAt).toBeNull();
    expect(docs()).toHaveLength(1);
  });

  test("an event that happens once is kept once, open or closed", async () => {
    const { id } = await raiseAlert(db, input("contracts:op:oo1"), T0, { once: true });
    await actOnAlert(db, new ObjectId(id), { action: "archive", note: null, by: "Mac · Safari" }, minutes(1));
    expect(await raiseAlert(db, input("contracts:op:oo1"), minutes(10), { once: true })).toEqual({ id, fresh: false });
    expect(docs()).toHaveLength(1);
    expect(steps()).toEqual(["found", "archived"]);
  });

  test("after one is archived, the same problem again is a new alert", async () => {
    const { id } = await raiseAlert(db, input("k"), T0);
    await actOnAlert(db, new ObjectId(id), { action: "archive", note: "Moved the mail.", by: "Mac · Safari" }, minutes(1));
    const next = await raiseAlert(db, input("k"), minutes(2));
    expect(next.fresh).toBe(true);
    expect(docs().map((doc) => doc.state)).toEqual(["closed", "open"]);
  });
});

describe("reminders and going back to normal", () => {
  test("a reminder adds to the open alert; when he archived it while the finding stood, it stays answered", async () => {
    const { id } = await raiseAlert(db, input("k"), T0);
    expect(await remindAlert(db, input("k"), T0, minutes(24 * 60))).toEqual({ id, fresh: false });
    expect(steps()).toEqual(["found", "again"]);

    await actOnAlert(db, new ObjectId(id), { action: "archive", note: "My change.", by: "Mac · Safari" }, minutes(24 * 60 + 5));
    expect(await remindAlert(db, input("k"), T0, minutes(48 * 60))).toBe("answered");
    expect(docs()).toHaveLength(1);
  });

  test("a reminder with no alert yet (a finding from before alerts were kept) raises one", async () => {
    expect(await remindAlert(db, input("k"), T0, minutes(5))).toMatchObject({ fresh: true });
  });

  test("nothing archives itself: back to normal, an alert stays open, marked so once", async () => {
    await raiseAlert(db, input("serious"), T0);
    await raiseAlert(db, input("warning", "warning"), T0);
    await clearAlert(db, "serious", minutes(10));
    await clearAlert(db, "warning", minutes(10));
    await clearAlert(db, "warning", minutes(12));
    expect(docs()[0]).toMatchObject({ state: "open", normalAt: minutes(10), openKey: "serious" });
    expect(docs()[1]).toMatchObject({ state: "open", normalAt: minutes(10), openKey: "warning" });
    expect(steps(1)).toEqual(["found", "normal"]);
    expect(await clearAlert(db, "nothing-open", minutes(11))).toBeNull();
  });
});

describe("his answers", () => {
  test("each is kept with the device and his note; archiving frees the key", async () => {
    const { id } = await raiseAlert(db, input("k"), T0);
    const oid = new ObjectId(id);
    expect(await actOnAlert(db, oid, { action: "investigating", note: null, by: "iPhone · Safari" }, minutes(1))).toEqual({ ok: true });
    expect(await actOnAlert(db, oid, { action: "note", note: "Asked Netlify.", by: "iPhone · Safari" }, minutes(2))).toEqual({ ok: true });
    expect(await actOnAlert(db, oid, { action: "archive", note: "Fixed.", by: "Mac · Chrome" }, minutes(3))).toEqual({ ok: true });
    expect(docs()[0]).toMatchObject({ state: "closed", closedAt: minutes(3) });
    expect(docs()[0]).not.toHaveProperty("openKey");
    expect(docs()[0]!.steps.slice(1)).toEqual([
      expect.objectContaining({ kind: "investigating", by: "iPhone · Safari", note: null }),
      expect.objectContaining({ kind: "note", by: "iPhone · Safari", note: "Asked Netlify." }),
      expect.objectContaining({ kind: "archived", by: "Mac · Chrome", note: "Fixed." }),
    ]);
  });

  test("an answer the alert can't take now is refused; a note needs words; a gone alert says so", async () => {
    const { id } = await raiseAlert(db, input("k"), T0);
    const oid = new ObjectId(id);
    expect(await actOnAlert(db, oid, { action: "restore", note: null, by: "Mac" }, minutes(1))).toMatchObject({ ok: false, status: 409 });
    expect(await actOnAlert(db, oid, { action: "note", note: null, by: "Mac" }, minutes(1))).toMatchObject({ ok: false, status: 409 });
    expect(await actOnAlert(db, new ObjectId(), { action: "archive", note: null, by: "Mac" }, minutes(1))).toMatchObject({ ok: false, status: 404 });
  });

  test("looking into it, and back to open", async () => {
    const { id } = await raiseAlert(db, input("k"), T0);
    const oid = new ObjectId(id);
    expect(await actOnAlert(db, oid, { action: "open", note: null, by: "Mac" }, minutes(1))).toMatchObject({ ok: false, status: 409 });
    await actOnAlert(db, oid, { action: "investigating", note: null, by: "Mac" }, minutes(2));
    expect(await actOnAlert(db, oid, { action: "open", note: "Not mine to fix.", by: "Mac" }, minutes(3))).toEqual({ ok: true });
    expect(docs()[0]).toMatchObject({ state: "open" });
    expect(docs()[0]!.steps.at(-1)).toMatchObject({ kind: "opened", note: "Not mine to fix." });
  });

  test("the same answer to several at once: each in its own history, and why the rest didn't take it", async () => {
    const a = await raiseAlert(db, input("a"), T0);
    const b = await raiseAlert(db, input("b", "news"), T0, { once: true });
    const c = await raiseAlert(db, input("c"), T0);
    await actOnAlert(db, new ObjectId(c.id), { action: "archive", note: null, by: "Mac" }, minutes(1));
    const result = await actOnAlerts(db, [a.id, b.id, c.id].map((id) => new ObjectId(id)), { action: "archive", note: null, by: "iPhone" }, minutes(2));
    expect(result).toEqual({ done: [a.id, b.id], failed: [{ id: c.id, error: "This alert can't take that now." }] });
    expect(docs().map((doc) => doc.state)).toEqual(["closed", "closed", "closed"]);
    expect(docs()[1]!.steps.at(-1)).toMatchObject({ kind: "archived", by: "iPhone" });
    expect(docs()[2]!.steps.at(-1)).toMatchObject({ kind: "archived", by: "Mac" });
  });

  test("restoring an archived alert, unless a newer one about it is open; restored, it is read", async () => {
    const { id } = await raiseAlert(db, input("k"), T0);
    const oid = new ObjectId(id);
    await actOnAlert(db, oid, { action: "archive", note: null, by: "Mac" }, minutes(1));
    await raiseAlert(db, input("k"), minutes(2));
    expect(await actOnAlert(db, oid, { action: "restore", note: null, by: "Mac" }, minutes(3))).toMatchObject({ ok: false, status: 409 });

    const newer = docs()[1]!._id;
    await actOnAlert(db, newer, { action: "archive", note: null, by: "Mac" }, minutes(4));
    expect(await actOnAlert(db, oid, { action: "restore", note: "Still wrong.", by: "Mac" }, minutes(5))).toEqual({ ok: true });
    expect(docs()[0]).toMatchObject({ state: "open", openKey: "k", closedAt: null, readAt: minutes(5) });
    expect(docs()[0]!.steps.at(-1)).toMatchObject({ kind: "restored", note: "Still wrong." });
  });
});

describe("read and unread", () => {
  test("his own change is news, unread until opened, then read — and open until he archives it", async () => {
    await recordChange(db, { title: "Passkey removed", body: "“Mac” was removed on iPhone · Safari.", links: [], by: "iPhone · Safari" }, T0);
    expect(docs()[0]).toMatchObject({ severity: "news", source: "you", state: "open", readAt: null });
    expect(docs()[0]!.steps[0]).toMatchObject({ kind: "found", by: "iPhone · Safari" });

    await viewAlert(db, docs()[0]!._id, "iPhone · Safari", minutes(1));
    expect(docs()[0]).toMatchObject({ state: "open", readAt: minutes(1) });
    await viewAlert(db, docs()[0]!._id, "iPhone · Safari", minutes(2));
    expect(steps()).toEqual(["found", "viewed"]);
  });

  test("every alert is unread until opened; seen again or back to normal, it is unread again", async () => {
    const { id } = await raiseAlert(db, input("k"), T0);
    const oid = new ObjectId(id);
    expect(docs()[0]).toMatchObject({ readAt: null });
    await viewAlert(db, oid, "Mac", minutes(1));
    expect(docs()[0]).toMatchObject({ state: "open", readAt: minutes(1) });

    await raiseAlert(db, input("k"), minutes(70));
    expect(docs()[0]).toMatchObject({ readAt: null, repeats: 1 });
    await viewAlert(db, oid, "iPhone", minutes(71));
    await clearAlert(db, "k", minutes(80));
    expect(docs()[0]).toMatchObject({ readAt: null, normalAt: minutes(80) });
    await viewAlert(db, oid, "Mac", minutes(81));
    expect(steps()).toEqual(["found", "viewed", "again", "viewed", "normal", "viewed"]);
    expect(docs()[0]).toMatchObject({ readAt: minutes(81) });
  });

  test("an archived alert isn't read or unread; a record from before read state was kept counts as unread", async () => {
    const { id } = await raiseAlert(db, input("k"), T0);
    await actOnAlert(db, new ObjectId(id), { action: "archive", note: null, by: "Mac" }, minutes(1));
    await viewAlert(db, new ObjectId(id), "Mac", minutes(2));
    expect(steps()).toEqual(["found", "archived"]);

    const older = await raiseAlert(db, input("older", "warning"), T0);
    delete (docs()[1] as { readAt?: unknown }).readAt;
    await viewAlert(db, new ObjectId(older.id), "Mac", minutes(3));
    expect(docs()[1]).toMatchObject({ readAt: minutes(3) });
  });

  test("a read alert can be made unread again, kept in its history with the device; opening it reads it again", async () => {
    const { id } = await raiseAlert(db, input("k"), T0);
    const oid = new ObjectId(id);
    await viewAlert(db, oid, "Mac", minutes(1));
    expect(await unreadAlert(db, oid, "iPhone · Safari", minutes(2))).toEqual({ ok: true });
    expect(docs()[0]).toMatchObject({ state: "open", readAt: null });
    expect(docs()[0]!.steps.at(-1)).toMatchObject({ kind: "unread", by: "iPhone · Safari" });
    expect(await unreadAlert(db, oid, "Mac", minutes(3))).toEqual({ ok: true });
    expect(steps()).toEqual(["found", "viewed", "unread"]);
    await viewAlert(db, oid, "Mac", minutes(4));
    expect(docs()[0]).toMatchObject({ readAt: minutes(4) });
  });

  test("an archived alert, or one that is gone, can't be made unread", async () => {
    const { id } = await raiseAlert(db, input("k"), T0);
    await actOnAlert(db, new ObjectId(id), { action: "archive", note: null, by: "Mac" }, minutes(1));
    expect(await unreadAlert(db, new ObjectId(id), "Mac", minutes(2))).toEqual({ ok: false, status: 409, error: "This alert is archived." });
    expect(await unreadAlert(db, new ObjectId(), "Mac", minutes(2))).toEqual({ ok: false, status: 404, error: "This alert is gone." });
    expect(steps()).toEqual(["found", "archived"]);
  });

  test("several chosen alerts are made unread at once; one already unread stays as it is, an archived or gone one is named", async () => {
    const read = await raiseAlert(db, input("read"), T0);
    const unread = await raiseAlert(db, input("unread"), T0);
    const archived = await raiseAlert(db, input("archived"), T0);
    await viewAlert(db, new ObjectId(read.id), "Mac", minutes(1));
    await actOnAlert(db, new ObjectId(archived.id), { action: "archive", note: null, by: "Mac" }, minutes(1));
    const gone = new ObjectId();
    const result = await unreadAlerts(db, [read.id, unread.id, archived.id, String(gone)].map((id) => new ObjectId(id)), "iPhone · Safari", minutes(2));
    expect(result).toEqual({
      done: [read.id, unread.id],
      failed: [
        { id: archived.id, error: "This alert is archived." },
        { id: String(gone), error: "This alert is gone." },
      ],
    });
    expect(docs().map((doc) => [doc.key, doc.readAt ?? null, doc.steps.map((step) => step.kind).join(",")])).toEqual([
      ["read", null, "found,viewed,unread"],
      ["unread", null, "found"],
      ["archived", null, "found,archived"],
    ]);
  });

  test("all news can be marked read at once, and stays open; the rest stay unread", async () => {
    await raiseAlert(db, input("k"), T0);
    await raiseAlert(db, input("contracts:sales:1", "news"), T0, { once: true });
    await raiseAlert(db, input("contracts:sales:2", "news"), T0, { once: true });
    expect(await viewAllNews(db, "Mac", minutes(2))).toBe(2);
    expect(docs().map((doc) => [doc.state, doc.readAt ?? null])).toEqual([
      ["open", null],
      ["open", minutes(2)],
      ["open", minutes(2)],
    ]);
    expect(await viewAllNews(db, "Mac", minutes(3))).toBe(0);
  });

  test("the Alerts screen gets the open ones and the archive, with dates as text", async () => {
    await raiseAlert(db, input("open"), T0);
    const { id } = await raiseAlert(db, input("closed"), T0);
    await actOnAlert(db, new ObjectId(id), { action: "archive", note: null, by: "Mac" }, minutes(1));
    const { open, archive } = await loadAdminAlerts(db);
    expect(open.map((item) => item.title)).toEqual(["Title open"]);
    expect(open[0]).toMatchObject({ readAt: null });
    expect(archive).toEqual([expect.objectContaining({ title: "Title closed", state: "closed", closedAt: minutes(1).toISOString() })]);
    expect(archive[0]!.steps.map((step) => step.at)).toEqual([T0.toISOString(), minutes(1).toISOString()]);
  });
});
