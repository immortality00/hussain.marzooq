import { afterEach, describe, expect, test, vi } from "vitest";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { royaltiesAlong } from "@/lib/client/royalties-along";

// What goes along with the next artwork step he signs: the royalties objkt paid in its wrapped tez, if any wait.

const SIGNERS = ["tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP", "tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb"];
const answer = (body: unknown, status = 200) => vi.stubGlobal("fetch", async () => new Response(JSON.stringify(body), { status }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("royaltiesAlong", () => {
  test("all of it, to the payout contract's own call, which can send it nowhere but the payout wallet", async () => {
    answer({ ok: true, waitingMutez: 1_250_000, signers: SIGNERS });
    expect(await royaltiesAlong()).toEqual({
      call: { contract: TEZOS_CONTRACTS.payout, entrypoint: "forward_fa12", args: { token: TEZOS_CONTRACTS.wrappedTez, amount: "1250000" } },
      signers: SIGNERS,
      asking: "It also sends 1.25 oXTZ in royalties to your payout wallet.",
      done: "1.25 oXTZ in royalties went to your payout wallet.",
    });
  });

  test.each([
    ["nothing waits", { ok: true, waitingMutez: 0, signers: [] }, 200],
    ["the amount isn't one", { ok: true, waitingMutez: "1250000", signers: SIGNERS }, 200],
    ["the amount is below zero", { ok: true, waitingMutez: -5, signers: SIGNERS }, 200],
    ["the chain index doesn't answer", { ok: false, error: "The chain index isn't answering." }, 502],
    ["he is signed out", { ok: false }, 401],
  ])("nothing when %s", async (_why, body, status) => {
    answer(body, status);
    expect(await royaltiesAlong()).toBeNull();
  });

  test("a slow answer never holds the step for more than 3 seconds", async () => {
    let limit: AbortSignal | undefined;
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
      limit = init.signal!;
      return new Promise((_resolve, reject) => init.signal!.addEventListener("abort", () => reject(init.signal!.reason)));
    });
    const started = Date.now();
    expect(await royaltiesAlong()).toBeNull();
    expect(limit!.aborted).toBe(true);
    expect(Date.now() - started).toBeLessThan(4_000);
  });
});
