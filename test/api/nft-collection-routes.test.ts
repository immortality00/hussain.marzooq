import { beforeEach, describe, expect, test, vi } from "vitest";
import { memory, memoryDb, resetMemoryDb } from "@/test/support/memory-db";
import { readKeptContracts } from "@/lib/server/nft-kept";

const later = vi.hoisted(() => [] as (() => unknown)[]);
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: (task: () => unknown) => void later.push(task) }));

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
  clearFixedWindowRateLimit: async () => {},
}));
vi.mock("@/lib/server/nft-contracts-state", () => ({
  readContractsState: async () => {
    if (chainDown.on) throw new Error("TzKT answered 503.");
    return { collection: { administrator: "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP" } };
  },
  readWalletBalances: async () => ({ tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP: 844_584_168 }),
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
  const signed = { ...form, identity: { password: "right" } };

  test("saved as mutez with Face ID / Touch ID or the password, read back, and kept as news", async () => {
    expect((await patch(form, "")).status).toBe(400);
    expect((await patch({ ...form, identity: { password: "wrong" } }, "")).status).toBe(403);
    expect(memory.collections.nft_collections ?? []).toHaveLength(0);

    const json = await (await patch(signed, "")).json();
    expect(json.settings).toMatchObject({ royaltyPercent: 10, minimumPriceMutez: 5_000_000, absoluteMinimumMutez: 2_000_000, commercialMinimumMutez: 20_000_000 });
    expect(memory.collections.nft_collections).toHaveLength(1);
    expect(memory.collections.admin_alerts).toEqual([
      expect.objectContaining({
        title: "Your collection's prices changed",
        severity: "news",
        source: "you",
        lines: ["Minimum price 5 XTZ, absolute minimum 2 XTZ, commercial rights minimum 20 XTZ, royalty 10%. You changed them on Device · Browser."],
      }),
    ]);

    const version = (memory.collections.nft_collections![0] as { updatedAt: Date }).updatedAt.toISOString();
    expect((await patch(signed, version)).status).toBe(200);
    expect(memory.collections.admin_alerts).toHaveLength(1);
  });

  test("refused with a reason; a change made on another device asks first", async () => {
    const bad = await patch({ ...signed, minimumPrice: "1" });
    expect(bad.status).toBe(400);
    expect((await bad.json()).error).toBe("Minimum price can't be below the absolute minimum.");
    await patch(signed, "");
    const stale = await patch(signed, "2026-01-01T00:00:00.000Z");
    expect(stale.status).toBe(409);
    expect((await stale.json()).code).toBe("RECORD_CHANGED");
  });
});

test("the contracts' state with each wallet's balance, or TzKT's failure as a 502", async () => {
  const body = await (await readChain()).json();
  expect(body.contracts.collection.administrator).toBe("tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP");
  expect(body.balances).toEqual({ tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP: 844_584_168 });
  // Kept, so the Collections page shows them at once next time.
  for (const task of later.splice(0)) await task();
  expect(await readKeptContracts(memoryDb as never)).toEqual({ contracts: body.contracts, balances: body.balances });
  chainDown.on = true;
  expect((await readChain()).status).toBe(502);
});

describe("confirm it's you", () => {
  test("the password, when no passkey exists", async () => {
    expect(await (await identityOptions()).json()).toEqual({ ok: true, method: "password" });
    expect((await post(confirmIdentity, { password: "right" })).status).toBe(200);
    expect((await post(confirmIdentity, { password: "wrong" })).status).toBe(403);
    expect((await post(confirmIdentity, {})).status).toBe(400);
  });

  test("Face ID answers the stored challenge, once", async () => {
    passkeys.count = 1;
    expect(await (await identityOptions()).json()).toMatchObject({ method: "passkey", options: { challenge: "challenge-1" } });
    expect((await post(confirmIdentity, { response: { id: "cred" } })).status).toBe(200);
    expect((await post(confirmIdentity, { response: { id: "cred" } })).status).toBe(400);
    await identityOptions();
    verified.ok = false;
    expect((await post(confirmIdentity, { response: { id: "cred" } })).status).toBe(403);
  });
});
