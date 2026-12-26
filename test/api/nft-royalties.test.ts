import { beforeEach, describe, expect, test, vi } from "vitest";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";

// What waits in the payout contract in objkt's wrapped tez, and who may send it on: read right before a step is signed.

const chain = vi.hoisted(() => ({ waiting: 0, down: false, asked: [] as string[] }));

vi.mock("@/lib/auth/admin", () => ({ requireAdminOr401: async () => null }));
vi.mock("@/lib/server/request-guards", () => ({ consumeFixedWindowRateLimit: async () => ({ limited: false, count: 1, resetAt: "" }) }));
vi.mock("@/lib/server/tzkt", () => ({
  tzktTokenBalance: async (account: string, token: string) => {
    chain.asked.push(`balance ${account} ${token}`);
    if (chain.down) throw new Error("TzKT did not answer: timeout");
    return chain.waiting;
  },
  tzktStorage: async (contract: string) => {
    chain.asked.push(`storage ${contract}`);
    return { administrator: "tz1Admin", guardian: "tz1Guardian", payout: "tz1Payout" };
  },
}));

import { GET } from "@/app/api/admin/nft/royalties/route";

const read = async () => {
  const res = await (GET as unknown as () => Promise<Response>)();
  return { status: res.status, body: await res.json() };
};

beforeEach(() => {
  chain.waiting = 0;
  chain.down = false;
  chain.asked = [];
});

describe("GET /api/admin/nft/royalties", () => {
  test("the amount, and the two wallets the payout contract lets send it on", async () => {
    chain.waiting = 500_000;
    expect(await read()).toEqual({ status: 200, body: { ok: true, waitingMutez: 500_000, signers: ["tz1Admin", "tz1Guardian"] } });
    expect(chain.asked[0]).toBe(`balance ${TEZOS_CONTRACTS.payout} ${TEZOS_CONTRACTS.wrappedTez}`);
  });

  test("nothing, or a speck anyone could have sent, is nothing — with one question to the chain", async () => {
    for (const waiting of [0, 9_999]) {
      chain.waiting = waiting;
      expect((await read()).body).toEqual({ ok: true, waitingMutez: 0, signers: [] });
    }
    expect(chain.asked.filter((question) => question.startsWith("storage"))).toEqual([]);
  });

  test("the chain index not answering is a 502 in words", async () => {
    chain.down = true;
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await read()).toEqual({ status: 502, body: { ok: false, error: "The chain index isn't answering. Try again in a moment." } });
  });
});
