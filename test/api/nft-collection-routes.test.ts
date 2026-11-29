import { beforeEach, describe, expect, test, vi } from "vitest";
import { memory, resetMemoryDb } from "@/test/support/memory-db";

const { chainDown, password, passkeys, verified } = vi.hoisted(() => ({
  chainDown: { on: false },
  password: { value: "right" },
  passkeys: { count: 0 },
  verified: { ok: true },
}));

vi.mock("@/lib/auth/admin", () => ({
  requireAdminOr401: async () => null,
  verifyAdminPassword: (value: string) => value === password.value,
}));
vi.mock("@/lib/server/db", async () => ({ getDb: async () => (await import("@/test/support/memory-db")).memoryDb }));
vi.mock("@/lib/server/request-guards", () => ({
  consumeFixedWindowRateLimit: async () => ({ limited: false, count: 1, resetAt: "" }),
}));
vi.mock("@/lib/server/nft-contracts-state", () => ({
  readContractsState: async () => {
    if (chainDown.on) throw new Error("TzKT answered 503.");
    return { collection: { administrator: "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP" } };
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

import { PATCH as saveCollection } from "@/app/api/admin/nft/collection/route";
import { GET as readChain } from "@/app/api/admin/nft/chain/route";
import { POST as identityOptions } from "@/app/api/admin/security/confirm-identity/options/route";
import { POST as confirmIdentity } from "@/app/api/admin/security/confirm-identity/route";

const form = { royalty: "10", minimumPrice: "5", absoluteMinimum: "2", commercialMinimum: "20" };
const patch = (body: unknown, version?: string) =>
  saveCollection(
    new Request("http://localhost/api", {
      method: "PATCH",
      body: JSON.stringify(body),
      headers: version === undefined ? {} : { "x-hm-expected-version": version },
    })
  );
const post = (handler: (req: Request) => Promise<Response>, body: unknown) =>
  handler(new Request("http://localhost/api", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  resetMemoryDb({});
  chainDown.on = false;
  passkeys.count = 0;
  verified.ok = true;
});

describe("collection settings", () => {
  test("saved as mutez, and read back", async () => {
    const json = await (await patch(form, "")).json();
    expect(json.settings).toMatchObject({ royaltyPercent: 10, minimumPriceMutez: 5_000_000, absoluteMinimumMutez: 2_000_000, commercialMinimumMutez: 20_000_000 });
    expect(memory.collections.nft_collections).toHaveLength(1);
  });

  test("refused with a reason; a change made on another device asks first", async () => {
    const bad = await patch({ ...form, minimumPrice: "1" });
    expect(bad.status).toBe(400);
    expect((await bad.json()).error).toBe("Minimum price can't be below the absolute minimum.");
    await patch(form, "");
    const stale = await patch(form, "2026-01-01T00:00:00.000Z");
    expect(stale.status).toBe(409);
    expect((await stale.json()).code).toBe("RECORD_CHANGED");
  });
});

test("the contracts' state, or TzKT's failure as a 502", async () => {
  expect((await (await readChain()).json()).contracts.collection.administrator).toBe("tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP");
  chainDown.on = true;
  expect((await readChain()).status).toBe(502);
});

describe("confirm it's you", () => {
  test("the password, when no passkey exists", async () => {
    expect(await (await identityOptions()).json()).toEqual({ ok: true, method: "password" });
    expect((await post(confirmIdentity, { password: "right" })).status).toBe(200);
    expect((await post(confirmIdentity, { password: "wrong" })).status).toBe(401);
    expect((await post(confirmIdentity, {})).status).toBe(401);
  });

  test("Face ID answers the stored challenge, once", async () => {
    passkeys.count = 1;
    expect(await (await identityOptions()).json()).toMatchObject({ method: "passkey", options: { challenge: "challenge-1" } });
    expect((await post(confirmIdentity, { response: { id: "cred" } })).status).toBe(200);
    expect((await post(confirmIdentity, { response: { id: "cred" } })).status).toBe(400);
    await identityOptions();
    verified.ok = false;
    expect((await post(confirmIdentity, { response: { id: "cred" } })).status).toBe(401);
  });
});
