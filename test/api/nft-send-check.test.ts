import { beforeEach, describe, expect, test, vi } from "vitest";

// Before copies are sent, the browser asks this public route what the chain says about the recipient for the
// sending wallet. Every fact comes from TzKT; nothing is kept.

const { chain, limits } = vi.hoisted(() => ({
  chain: { sentTo: new Set<string>(), used: true, down: false },
  limits: new Set<string>(),
}));

vi.mock("@/lib/server/request-guards", () => ({
  consumeFixedWindowRateLimit: async ({ bucket }: { bucket: string }) => ({ limited: limits.has(bucket), count: 1, resetAt: "" }),
}));
vi.mock("@/lib/server/tzkt", () => {
  const up = () => {
    if (chain.down) throw new Error("TzKT did not answer: timeout");
  };
  return {
    tzktRecipientsOf: async () => (up(), new Set(chain.sentTo)),
    tzktAccountUsed: async () => (up(), chain.used),
  };
});
vi.mock("@/lib/server/watch/wallets", () => ({
  readWallets: async () => {
    if (chain.down) throw new Error("TzKT did not answer: timeout");
    return { names: new Map(), wallets: [{ address: ADMIN_WALLET, label: "the admin wallet" }] };
  },
}));

import { POST } from "@/app/api/nft/send-check/route";
import { forgetCollectionWallets } from "@/lib/server/nft-send-check";

const ADMIN_WALLET = "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP";
const COLLECTOR = "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq";
const FRIEND = "tz1VSUr8wwNhLAzempoch5d6hLRiTh8Cjcjb";

const post = (body: unknown, headers: Record<string, string> = {}) =>
  POST(
    new Request("http://localhost:3200/api/nft/send-check", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
      headers: { host: "localhost:3200", "content-type": "application/json", ...headers },
    })
  );

beforeEach(() => {
  forgetCollectionWallets();
  Object.assign(chain, { sentTo: new Set([FRIEND]), used: true, down: false });
  limits.clear();
});

describe("POST /api/nft/send-check", () => {
  test("another site, a body that isn't a JSON object, or addresses that aren't Tezos addresses", async () => {
    expect((await post({ wallet: COLLECTOR, recipient: FRIEND }, { origin: "https://evil.example" })).status).toBe(403);
    expect((await post("not json")).status).toBe(400);
    expect((await post([COLLECTOR])).status).toBe(400);
    expect((await post({ wallet: "KT1BQMaf7VLwAFmn6v4U3m9V8GBvdbCyM6Bf", recipient: FRIEND })).status).toBe(400);
    expect((await post({ wallet: COLLECTOR, recipient: `${FRIEND}%foo` })).status).toBe(400);
    expect((await post({ wallet: COLLECTOR, recipient: { $ne: null } })).status).toBe(400);
    expect((await post({ wallet: COLLECTOR, recipient: "x".repeat(5000) })).status).toBe(400);
  });

  test("an address the wallet has sent to before: no lookalike, no warning", async () => {
    expect(await (await post({ wallet: COLLECTOR, recipient: FRIEND })).json()).toEqual({
      ok: true,
      check: { sentBefore: true, lookalikeOf: null, contract: false, used: true },
    });
  });

  test("a lookalike of an address it has sent to, or of the collection's own wallet, is named", async () => {
    const fakeFriend = `tz1VSUr8${"Q".repeat(23)}Cjcjb`;
    expect((await (await post({ wallet: COLLECTOR, recipient: fakeFriend })).json()).check.lookalikeOf).toBe(FRIEND);
    const fakeAdmin = `tz1YQYn8${"Q".repeat(23)}dEsAP`;
    expect((await (await post({ wallet: COLLECTOR, recipient: fakeAdmin })).json()).check.lookalikeOf).toBe(ADMIN_WALLET);
    // The collection's wallet itself is not a lookalike of anything.
    expect((await (await post({ wallet: COLLECTOR, recipient: ADMIN_WALLET })).json()).check.lookalikeOf).toBeNull();
  });

  test("a contract and an address never used are reported", async () => {
    chain.used = false;
    const body = await (await post({ wallet: COLLECTOR, recipient: "KT1BQMaf7VLwAFmn6v4U3m9V8GBvdbCyM6Bf" })).json();
    expect(body.check).toEqual({ sentBefore: false, lookalikeOf: null, contract: true, used: false });
  });

  test("limited per visitor and for the whole site", async () => {
    limits.add("nft-send-check");
    expect((await post({ wallet: COLLECTOR, recipient: FRIEND })).status).toBe(429);
    limits.clear();
    limits.add("nft-send-check-site");
    expect((await post({ wallet: COLLECTOR, recipient: FRIEND })).status).toBe(429);
  });

  test("TzKT down: a plain 502", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    chain.down = true;
    const res = await post({ wallet: COLLECTOR, recipient: FRIEND });
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: "The chain can't be read right now. Try again shortly." });
  });
});
