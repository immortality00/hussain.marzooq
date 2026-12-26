import { beforeEach, describe, expect, test, vi } from "vitest";
import { ObjectId } from "mongodb";
import { memory, memoryDb, resetMemoryDb } from "@/test/support/memory-db";
import type { Db } from "mongodb";

// The Alerts screen's routes and the other changes that need "it's me" sent with them: every answer to an alert, and
// turning notifications off. The server checks Face ID / Touch ID or the password itself; opening news needs neither.

const { passkeys, verified, attempts } = vi.hoisted(() => ({ passkeys: { count: 0 }, verified: { ok: true }, attempts: new Map<string, number>() }));

vi.mock("@/lib/auth/admin", () => ({
  requireAdminOr401: async () => null,
  verifyAdminPassword: (value: string) => value === "right",
}));
vi.mock("@/lib/server/db", async () => ({ getDb: async () => (await import("@/test/support/memory-db")).memoryDb }));
vi.mock("@/lib/server/request-guards", () => ({
  consumeFixedWindowRateLimit: async ({ bucket, limit }: { bucket: string; limit: number }) => {
    const count = (attempts.get(bucket) ?? 0) + 1;
    attempts.set(bucket, count);
    return { limited: count > limit, count, resetAt: "" };
  },
  clearFixedWindowRateLimit: async ({ bucket }: { bucket: string }) => {
    attempts.delete(bucket);
  },
}));
vi.mock("@/lib/server/passkeys", () => ({
  countPasskeys: async () => passkeys.count,
  passkeyAuthenticationOptions: async () => ({ challenge: "challenge-1" }),
  verifyPasskeyAnswer: async () => verified.ok,
}));
vi.mock("@/lib/server/admin-security", () => {
  let stored: string | null = null;
  return {
    saveIdentityChallenge: async (challenge: string) => {
      stored = challenge;
    },
    takeIdentityChallenge: async () => {
      const value = stored;
      stored = null;
      return value;
    },
  };
});

import { POST as answer } from "@/app/api/admin/alerts/[id]/route";
import { POST as answerMany } from "@/app/api/admin/alerts/bulk/route";
import { POST as viewAll } from "@/app/api/admin/alerts/viewed/route";
import { POST as unreadMany } from "@/app/api/admin/alerts/unread/route";
import { DELETE as pushOff } from "@/app/api/admin/push/route";
import { POST as identityOptions } from "@/app/api/admin/security/confirm-identity/options/route";
import { actOnAlert } from "@/lib/server/alerts/actions";
import { raiseAlert } from "@/lib/server/alerts/records";

const db = memoryDb as unknown as Db;
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15";
const request = (method: string, body: unknown) =>
  new Request("https://hussain.art/api/admin/alerts", {
    method,
    headers: { "content-type": "application/json", "user-agent": MAC },
    body: JSON.stringify(body),
  });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
type Doc = {
  _id: ObjectId;
  state: string;
  readAt?: Date | null;
  title?: string;
  steps: { kind: string; by: string | null; note: string | null }[];
};
const docs = () => (memory.collections.admin_alerts ?? []) as unknown as Doc[];

const serious = () =>
  raiseAlert(db, { key: "finding:dns:hussain.art:MX", severity: "serious", source: "domains", title: "DNS changed", body: "B.", lines: ["L."], links: [] }, new Date());

beforeEach(() => {
  resetMemoryDb();
  memory.unique.admin_alerts = ["openKey"];
  passkeys.count = 0;
  verified.ok = true;
  attempts.clear();
});

describe("answering an alert", () => {
  test("only with Face ID / Touch ID or the password, and kept with the device and the note", async () => {
    const { id } = await serious();
    expect((await answer(request("POST", { action: "archive" }), ctx(id))).status).toBe(400);
    expect((await answer(request("POST", { action: "archive", identity: { password: "wrong" } }), ctx(id))).status).toBe(403);
    expect(docs()[0]!.state).toBe("open");

    const res = await answer(request("POST", { action: "archive", note: " Fixed at Netlify. ", identity: { password: "right" } }), ctx(id));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.alerts.open).toEqual([]);
    expect(json.alerts.archive).toEqual([expect.objectContaining({ id, state: "closed" })]);
    expect(docs()[0]!.steps[1]).toMatchObject({ kind: "archived", by: "Mac · Safari", note: "Fixed at Netlify." });
  });

  test("Face ID answers the challenge it was given, once", async () => {
    passkeys.count = 1;
    const { id } = await serious();
    await identityOptions();
    const face = { action: "investigating", identity: { response: { id: "cred" } } };
    expect((await answer(request("POST", face), ctx(id))).status).toBe(200);
    expect((await answer(request("POST", { ...face, action: "note", note: "Hi" }), ctx(id))).status).toBe(400);
    await identityOptions();
    verified.ok = false;
    expect((await answer(request("POST", { ...face, action: "note", note: "Hi" }), ctx(id))).status).toBe(403);
    expect(docs()[0]!.steps.map((step) => step.kind)).toEqual(["found", "investigating"]);
  });

  test("an unknown answer (Dismiss and Expected change are gone), a long note, a bad id or a gone alert is refused plainly", async () => {
    const { id } = await serious();
    for (const action of ["explode", "dismiss", "expected", "resolve", "reopen"]) {
      expect((await answer(request("POST", { action, identity: { password: "right" } }), ctx(id))).status, action).toBe(400);
    }
    expect((await answer(request("POST", { action: "note", note: "x".repeat(2001), identity: { password: "right" } }), ctx(id))).status).toBe(400);
    expect((await answer(request("POST", { action: "archive", identity: { password: "right" } }), ctx("nope"))).status).toBe(400);
    const gone = await answer(request("POST", { action: "archive", identity: { password: "right" } }), ctx(String(new ObjectId())));
    expect(gone.status).toBe(404);
    expect(await gone.json()).toMatchObject({ error: "This alert is gone." });
  });
});

describe("the password's limit", () => {
  test("only wrong passwords count: a right one clears them, so every change can ask", async () => {
    const { id } = await serious();
    const note = (password: string) => answer(request("POST", { action: "note", note: "Hi", identity: { password } }), ctx(id));
    for (let i = 0; i < 8; i += 1) expect((await note("right")).status).toBe(200);
    for (let i = 0; i < 4; i += 1) expect((await note("wrong")).status).toBe(403);
    expect((await note("right")).status).toBe(200);
    for (let i = 0; i < 5; i += 1) expect((await note("wrong")).status).toBe(403);
    expect((await note("right")).status).toBe(429);
    expect(docs()[0]!.steps.filter((step) => step.kind === "note")).toHaveLength(9);
  });
});

describe("reading", () => {
  test("any alert opened is read — no Face ID — and stays open", async () => {
    const { id } = await serious();
    expect((await answer(request("POST", { action: "view" }), ctx(id))).status).toBe(200);
    expect(docs()[0]).toMatchObject({ state: "open", readAt: expect.any(Date) });
    expect(docs()[0]!.steps.at(-1)).toMatchObject({ kind: "viewed", by: "Mac · Safari" });
  });

  test("news opened is read and stays open; all of it at once too", async () => {
    const news = (key: string) =>
      raiseAlert(db, { key, severity: "news", source: "contracts", title: key, body: "B.", lines: ["L."], links: [] }, new Date(), { once: true });
    const { id } = await news("contracts:sales:1");
    await news("contracts:sales:2");
    expect((await answer(request("POST", { action: "view" }), ctx(id))).status).toBe(200);
    expect(docs().map((doc) => [doc.state, Boolean(doc.readAt)])).toEqual([
      ["open", true],
      ["open", false],
    ]);
    const json = await (await viewAll(request("POST", {}))).json();
    expect(json.alerts.open.map((item: { readAt: string | null }) => Boolean(item.readAt))).toEqual([true, true]);
    expect(docs()[1]!.steps[1]).toMatchObject({ kind: "viewed", by: "Mac · Safari" });
  });

  test("a read alert is made unread again with no Face ID; an archived one is refused with the screen's data", async () => {
    const { id } = await serious();
    await answer(request("POST", { action: "view" }), ctx(id));
    const res = await answer(request("POST", { action: "unread" }), ctx(id));
    expect(res.status).toBe(200);
    expect((await res.json()).alerts.open[0]).toMatchObject({ readAt: null });
    expect(docs()[0]).toMatchObject({ state: "open", readAt: null });
    expect(docs()[0]!.steps.at(-1)).toMatchObject({ kind: "unread", by: "Mac · Safari" });

    await actOnAlert(db, new ObjectId(id), { action: "archive", note: null, by: "Mac · Safari" }, new Date());
    const refused = await answer(request("POST", { action: "unread" }), ctx(id));
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ ok: false, error: "This alert is archived.", alerts: { archive: [expect.anything()] } });
    expect((await answer(request("POST", { action: "unread" }), ctx(new ObjectId().toHexString()))).status).toBe(404);
  });

  test("several chosen alerts are made unread with no Face ID; each kept with the device; bad ids are refused", async () => {
    const { id } = await serious();
    await answer(request("POST", { action: "view" }), ctx(id));
    const res = await unreadMany(request("POST", { ids: [id] }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, done: [id], failed: [], alerts: { open: [{ readAt: null }] } });
    expect(docs()[0]!.steps.at(-1)).toMatchObject({ kind: "unread", by: "Mac · Safari" });
    for (const body of [{}, { ids: [] }, { ids: ["aaaaaaaaaaaa"] }, { ids: [{ $gt: "" }] }, { ids: id }]) {
      expect((await unreadMany(request("POST", body))).status).toBe(400);
    }
    const tooMany = Array.from({ length: 301 }, () => new ObjectId().toHexString());
    expect((await unreadMany(request("POST", { ids: tooMany }))).status).toBe(400);
  });

  test("the alerts about a row he opened are read by id, the others stay unread", async () => {
    const inquiry = (key: string) =>
      raiseAlert(db, { key, severity: "warning", source: "inquiries", title: key, body: "B.", lines: ["L."], links: [] }, new Date(), { once: true });
    const { id } = await inquiry("inquiry:1");
    await inquiry("inquiry:2");
    const res = await viewAll(request("POST", { ids: [id] }));
    expect(res.status).toBe(200);
    expect(docs().map((doc) => Boolean(doc.readAt))).toEqual([true, false]);
    expect(docs()[0]!.steps.at(-1)).toMatchObject({ kind: "viewed", by: "Mac · Safari" });
  });

  test("anything but a JSON object, or ids that aren't 1 to 50 alert ids, is refused and reads nothing", async () => {
    await serious();
    const raw = (body: string) =>
      viewAll(new Request("https://hussain.art/api/admin/alerts/viewed", { method: "POST", headers: { "content-type": "application/json" }, body }));
    for (const res of [
      await raw("not json"),
      await raw("[1,2]"),
      await raw(""),
      await raw(JSON.stringify({ ids: "x".repeat(5000) })),
      await viewAll(request("POST", { ids: [] })),
      await viewAll(request("POST", { ids: ["aaaaaaaaaaaa"] })),
      await viewAll(request("POST", { ids: [{ $gt: "" }] })),
      await viewAll(request("POST", { ids: Array.from({ length: 51 }, () => new ObjectId().toHexString()) })),
    ]) {
      expect(res.status).toBe(400);
    }
    expect(docs()[0]!.readAt ?? null).toBeNull();
  });
});

describe("answering several at once", () => {
  const several = async () => [(await serious()).id, (await raiseAlert(db, { key: "finding:balance:tz1", severity: "warning", source: "wallets", title: "Low", body: "B.", lines: [], links: [] }, new Date())).id];

  test("one Face ID / Touch ID or password for all, each kept in its own history", async () => {
    const ids = await several();
    expect((await answerMany(request("POST", { ids, action: "archive" }))).status).toBe(400);
    expect((await answerMany(request("POST", { ids, action: "archive", identity: { password: "wrong" } }))).status).toBe(403);
    expect(docs().map((doc) => doc.state)).toEqual(["open", "open"]);

    const res = await answerMany(request("POST", { ids, action: "archive", identity: { password: "right" } }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, done: ids, failed: [], alerts: { open: [] } });
    expect(docs().map((doc) => [doc.state, doc.steps.at(-1)?.kind, doc.steps.at(-1)?.by])).toEqual([
      ["closed", "archived", "Mac · Safari"],
      ["closed", "archived", "Mac · Safari"],
    ]);

    passkeys.count = 1;
    await identityOptions();
    const face = { response: { id: "cred" } };
    const back = await (await answerMany(request("POST", { ids, action: "restore", identity: face }))).json();
    expect(back).toMatchObject({ done: ids, failed: [] });
    expect((await answerMany(request("POST", { ids, action: "archive", identity: face }))).status).toBe(400);
  });

  test("one that can't take it is named; the rest still do", async () => {
    const [first, second] = await several();
    await answerMany(request("POST", { ids: [first], action: "archive", identity: { password: "right" } }));
    const json = await (await answerMany(request("POST", { ids: [first, second], action: "archive", identity: { password: "right" } }))).json();
    expect(json).toMatchObject({ done: [second], failed: [{ id: first, error: "This alert can't take that now." }] });
  });

  test("anything but a list of alert ids, or another answer, is refused plainly", async () => {
    const ids = await several();
    const right = { password: "right" };
    for (const body of [
      { ids, action: "note", identity: right },
      { ids, action: "investigating", identity: right },
      { ids, action: "dismiss", identity: right },
      { ids, action: "expected", identity: right },
      { ids: [], action: "archive", identity: right },
      { ids: "all", action: "archive", identity: right },
      { ids: ["nope"], action: "archive", identity: right },
      { ids: [{ $ne: null }], action: "archive", identity: right },
      { ids: Array.from({ length: 301 }, () => String(new ObjectId())), action: "archive", identity: right },
    ]) {
      expect((await answerMany(request("POST", body))).status, JSON.stringify(body).slice(0, 60)).toBe(400);
    }
    expect(docs().map((doc) => doc.state)).toEqual(["open", "open"]);
  });
});

describe("turning notifications off", () => {
  const device = (endpoint: string, label: string) => ({ _id: new ObjectId(), endpoint, label, keys: {}, createdAt: new Date(), updatedAt: new Date() });

  test("needs Face ID / Touch ID or the password, and is kept as news naming the device", async () => {
    resetMemoryDb({ push_subscriptions: [device("https://web.push.apple.com/a", "iPhone · Safari")] });
    expect((await pushOff(request("DELETE", { endpoint: "https://web.push.apple.com/a" }))).status).toBe(400);
    expect((await pushOff(request("DELETE", { endpoint: "https://web.push.apple.com/a", identity: { password: "wrong" } }))).status).toBe(403);
    expect(memory.collections.push_subscriptions).toHaveLength(1);

    const off = await pushOff(request("DELETE", { endpoint: "https://web.push.apple.com/a", identity: { password: "right" } }));
    expect(off.status).toBe(200);
    expect(memory.collections.push_subscriptions).toHaveLength(0);
    expect(docs()).toEqual([
      expect.objectContaining({
        title: "Notifications are off on iPhone · Safari",
        severity: "news",
        lines: ["You turned them off on Mac · Safari. Not you? Change your password now."],
      }),
    ]);
  });

  test("removing another device by its id", async () => {
    const ipad = device("https://web.push.apple.com/b", "iPad · Safari");
    resetMemoryDb({ push_subscriptions: [ipad] });
    const res = await pushOff(request("DELETE", { id: String(ipad._id), identity: { password: "right" } }));
    expect(res.status).toBe(200);
    expect(docs()[0]).toMatchObject({ lines: [expect.stringMatching(/^You removed it on /)] });
    expect((await pushOff(request("DELETE", { identity: { password: "right" } }))).status).toBe(400);
  });
});
