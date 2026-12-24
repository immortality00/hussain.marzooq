import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

// The admin's chain actions follow an operation through the site, which reads it from TzKT (Gate 2, 2026-12-16:
// scanning blocks over the node from the moment the wallet was asked ran past Taquito's 3-minute limit).

vi.mock("@/lib/auth/admin", () => ({ requireAdminOr401: async () => null }));
vi.mock("@/lib/server/request-guards", () => ({
  consumeFixedWindowRateLimit: async () => ({ limited: false, count: 1, resetAt: "" }),
}));

const HASH = "ooQVjqaJHA8cJkEw6AJY6mpXkbBX9CP1RasN484bNYLZo7bUWdH";
let tzkt: { status: number; body: unknown } | "down" = { status: 200, body: [] };
const asked: string[] = [];

beforeEach(() => {
  asked.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      asked.push(String(url));
      if (tzkt === "down") throw new TypeError("fetch failed");
      return new Response(JSON.stringify(tzkt.body), { status: tzkt.status, headers: { "content-type": "application/json" } });
    })
  );
});
afterEach(() => vi.unstubAllGlobals());

async function post(body: unknown) {
  const { POST } = await import("@/app/api/admin/nft/operation/route");
  const response = await POST(new Request("http://localhost/api/admin/nft/operation", { method: "POST", body: JSON.stringify(body) }));
  return { status: response.status, body: await response.json() };
}

describe("POST /api/admin/nft/operation", () => {
  test("pending until TzKT has the operation's block", async () => {
    tzkt = { status: 200, body: [] };
    expect(await post({ hash: HASH })).toEqual({ status: 200, body: { ok: true, state: "pending", errors: [] } });
    expect(asked).toEqual([`https://api.shadownet.tzkt.io/v1/operations/${HASH}`]);
    tzkt = { status: 404, body: null };
    expect((await post({ hash: HASH })).body.state).toBe("pending");
  });

  test("applied once every operation in the group is", async () => {
    tzkt = { status: 200, body: [{ type: "reveal", status: "applied" }, { type: "transaction", status: "applied" }] };
    expect((await post({ hash: HASH })).body).toEqual({ ok: true, state: "applied", errors: [] });
  });

  test("failed when any is, with the chain's error types once each", async () => {
    tzkt = {
      status: 200,
      body: [
        { type: "transaction", status: "backtracked" },
        { type: "transaction", status: "failed", errors: [{ type: "michelson_v1.runtime_error" }, { type: "michelson_v1.script_rejected" }] },
        { type: "transaction", status: "skipped", errors: [{ type: "michelson_v1.script_rejected" }] },
      ],
    };
    expect((await post({ hash: HASH })).body).toEqual({
      ok: true,
      state: "failed",
      errors: ["michelson_v1.runtime_error", "michelson_v1.script_rejected"],
    });
  });

  test("a hash that isn't one is refused before TzKT is asked; TzKT down is a 502 in words", async () => {
    for (const body of [{}, { hash: "not-a-hash" }, { hash: `${HASH}x` }, { hash: 42 }]) {
      expect((await post(body)).status).toBe(400);
    }
    expect(asked).toEqual([]);
    tzkt = "down";
    const down = await post({ hash: HASH });
    expect(down.status).toBe(502);
    expect(down.body.error).toBe("The chain index isn't answering. Try again in a moment.");
  });
});

describe("followAdminOperation", () => {
  const replies: unknown[] = [];
  beforeEach(() => {
    replies.length = 0;
    vi.doMock("@/lib/client/admin-store", () => ({
      adminWrite: vi.fn(async () => {
        const next = replies.shift();
        if (next instanceof Error) throw next;
        return new Response(JSON.stringify(next ?? { ok: true, state: "pending", errors: [] }), { status: 200 });
      }),
    }));
  });
  afterEach(() => vi.doUnmock("@/lib/client/admin-store"));

  test("asks every 3 s until the chain has applied it; a failed look is just another look", async () => {
    const { followAdminOperation } = await import("@/lib/client/nft-admin-api");
    replies.push({ ok: true, state: "pending", errors: [] }, new TypeError("Failed to fetch"), { ok: true, state: "applied", errors: [] });
    const waits: number[] = [];
    await followAdminOperation(HASH, { wait: async (ms) => void waits.push(ms) });
    expect(waits).toEqual([3_000, 3_000]);
  });

  test("the chain's refusal is thrown in words; four minutes with nothing is 'not seen', never 'not done'", async () => {
    const { followAdminOperation, OperationNotSeen } = await import("@/lib/client/nft-admin-api");
    replies.push({ ok: true, state: "failed", errors: ["michelson_v1.script_rejected"] });
    await expect(followAdminOperation(HASH, { wait: async () => undefined })).rejects.toThrow(
      "the chain refused it (michelson_v1.script_rejected). Only the network fee was spent."
    );
    const unseen = await followAdminOperation(HASH, { giveUpMs: 0 }).catch((error: unknown) => error);
    expect(unseen).toBeInstanceOf(OperationNotSeen);
    expect((unseen as Error).message).toBe("Sent, but the chain hasn't shown it after 4 minutes. It may still land: reload this page in a minute.");
  });
});
