// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { ExtraCall } from "@/lib/client/tezos-wallet";

// A step's calls with one more that goes along when it can (royalties sent on to the payout wallet): it never keeps the
// step from going, and the wallet is only asked for what the contracts agreed to.

const ME = "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP";
const OTHER = "tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb";

const chain = vi.hoisted(() => ({
  /** The entry points in each simulated and each sent operation, in order. */
  simulated: [] as string[][],
  sent: [] as string[][],
  /** What the node says to a group holding this entry point. */
  refuses: new Map<string, string>(),
  down: false,
  missing: new Set<string>(),
}));

vi.mock("@ecadlabs/beacon-ui", () => ({ getiOSList: () => [] }));
vi.mock("@/lib/client/tezos-rpc", () => ({ nodeWithBackup: () => "node" }));
vi.mock("@taquito/taquito", () => {
  const entrypoint = (name: string) => Object.assign(() => ({ toTransferParams: () => ({ name }), name }), {});
  return {
    OpKind: { TRANSACTION: "transaction" },
    TezosToolkit: class {
      setWalletProvider() {}
      estimate = {
        batch: async (calls: { name: string }[]) => {
          const names = calls.map(({ name }) => name);
          chain.simulated.push(names);
          if (chain.down) throw new Error("fetch failed");
          for (const name of names) {
            const code = chain.refuses.get(name);
            // As Taquito throws a contract's refusal (isContractRefusal, lib/nft/contract-errors.ts).
            if (code) throw Object.assign(new Error(code), { name: "TezosOperationError", errors: [{ id: "proto.alpha.michelson_v1.script_rejected", with: { string: code } }] });
          }
        },
      };
      wallet = {
        at: async () => ({ methodsObject: new Proxy({}, { get: (_, name: string) => (chain.missing.has(name) ? undefined : entrypoint(name)) }) }),
        pkh: async () => ME,
        pk: async () => "edpk",
        batch: () => {
          const names: string[] = [];
          return { withContractCall: ({ name }: { name: string }) => names.push(name), send: async () => (chain.sent.push(names), { opHash: "ooHash" }) };
        },
      };
    },
  };
});
vi.mock("@taquito/beacon-wallet", () => ({
  BeaconEvent: { ACTIVE_ACCOUNT_SET: "set" },
  BeaconWallet: class {
    client = { getActiveAccount: async () => ({ address: ME, network: { type: "shadownet" } }), subscribeToEvent: async () => {} };
  },
}));

const list = { contract: "KT1sale", entrypoint: "set_sale", args: null };
const royalties: ExtraCall = {
  call: { contract: "KT1payout", entrypoint: "forward_fa12", args: null },
  signers: [ME, OTHER],
  asking: "It also sends 0.5 oXTZ in royalties to your payout wallet.",
  done: "0.5 oXTZ in royalties went to your payout wallet.",
};

async function send(extra: ExtraCall | null | undefined) {
  const { sendCalls } = await import("@/lib/client/tezos-wallet");
  const asked: (ExtraCall | null)[] = [];
  const result = await sendCalls([list], { extra: extra === undefined ? undefined : Promise.resolve(extra), onAsking: (along) => asked.push(along) });
  return { result, asked };
}

beforeEach(() => {
  vi.resetModules();
  chain.simulated = [];
  chain.sent = [];
  chain.refuses.clear();
  chain.down = false;
  chain.missing.clear();
});

describe("an extra call", () => {
  test("goes last, in the same approval, asked about once with the others, and is named before the wallet opens", async () => {
    const { result, asked } = await send(royalties);
    expect(chain.simulated).toEqual([["set_sale", "forward_fa12"]]);
    expect(chain.sent).toEqual([["set_sale", "forward_fa12"]]);
    expect(asked).toEqual([royalties]);
    expect(result).toEqual({ hash: "ooHash", extra: royalties });
  });

  test.each([
    ["there is none", null],
    ["it isn't asked for", undefined],
    ["this wallet can't sign it", { ...royalties, signers: [OTHER] }],
  ])("stays out when %s", async (_why, extra) => {
    const { result, asked } = await send(extra);
    expect(chain.simulated).toEqual([["set_sale"]]);
    expect(chain.sent).toEqual([["set_sale"]]);
    expect(asked).toEqual([null]);
    expect(result.extra).toBeNull();
  });

  test("refused by its contract: the step goes without it", async () => {
    chain.refuses.set("forward_fa12", "NotEnoughBalance");
    const { result } = await send(royalties);
    expect(chain.simulated).toEqual([["set_sale", "forward_fa12"], ["set_sale"]]);
    expect(chain.sent).toEqual([["set_sale"]]);
    expect(result.extra).toBeNull();
  });

  test("the step itself refused: its own answer, and the wallet never opens", async () => {
    chain.refuses.set("set_sale", "BELOW_FLOOR");
    await expect(send(royalties)).rejects.toThrow("BELOW_FLOOR");
    expect(chain.sent).toEqual([]);
  });

  test("a contract without that entry point, or a node that can't be asked: the step goes without it", async () => {
    chain.missing.add("forward_fa12");
    expect((await send(royalties)).result.extra).toBeNull();
    chain.missing.clear();
    chain.down = true;
    expect((await send(royalties)).result.extra).toBeNull();
    expect(chain.sent).toEqual([["set_sale"], ["set_sale"]]);
  });
});
