import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { FAILED_NODE_REST_MS, nodeWithBackup } from "@/lib/client/tezos-rpc";

const FIRST = "https://first.example";
const SECOND = "https://second.example/mainnet";
const HASH = "BKq3Lg8EYQvd6ZGXeFVXG1o9zVzCJCiBZHXKDMZNbKVjsEtLvVD";

let calls: string[];
let answers: Record<string, () => Response | Promise<Response>>;
const ok = () => Response.json(HASH);
const status = (code: number, body = "[]") => () => new Response(body, { status: code });
const hostsAsked = () => calls.map((url) => new URL(url).hostname);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  calls = [];
  answers = { [new URL(FIRST).hostname]: ok, [new URL(SECOND).hostname]: ok };
  vi.stubGlobal("fetch", async (url: string) => {
    calls.push(url);
    return answers[new URL(url).hostname]!();
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the Tezos node and its backup", () => {
  test("only the first is asked while it answers", async () => {
    const node = nodeWithBackup([FIRST, SECOND]);
    expect(await node.getBlockHash()).toBe(HASH);
    expect(calls).toEqual([`${FIRST}/chains/main/blocks/head/hash`]);
  });

  test("the second answers the same question when the first is unreachable, overloaded or refuses the site", async () => {
    for (const failure of [() => Promise.reject(new TypeError("Failed to fetch")), status(500), status(429), status(401), status(403)]) {
      calls = [];
      answers["first.example"] = failure;
      const node = nodeWithBackup([FIRST, SECOND]);
      expect(await node.getBlockHash()).toBe(HASH);
      expect(calls.at(-1)).toBe(`${SECOND}/chains/main/blocks/head/hash`);
    }
  });

  test("after a failure the second is asked first for a minute, then the first again", async () => {
    answers["first.example"] = status(500);
    const node = nodeWithBackup([FIRST, SECOND]);
    await node.getBlockHash();
    calls = [];
    answers["first.example"] = ok;
    await node.getBlockHash();
    expect(hostsAsked()).toEqual(["second.example"]);
    vi.setSystemTime(Date.now() + FAILED_NODE_REST_MS + 1);
    calls = [];
    await node.getBlockHash();
    expect(hostsAsked()).toEqual(["first.example"]);
  });

  test("while the first rests, it is still asked when the second fails too", async () => {
    answers["first.example"] = status(500);
    const node = nodeWithBackup([FIRST, SECOND]);
    await node.getBlockHash();
    answers["first.example"] = ok;
    answers["second.example"] = status(500);
    calls = [];
    expect(await node.getBlockHash()).toBe(HASH);
    expect(hostsAsked().at(0)).toBe("second.example");
    expect(hostsAsked().at(-1)).toBe("first.example");
  });

  test("a real answer is never asked twice: 'no such contract', or the chain refusing an empty wallet with a 500", async () => {
    // What both mainnet nodes answered on 2026-12-24 for a wallet that holds nothing.
    const empty = '[{"kind":"branch","id":"proto.026-PtUSHuai.implicit.empty_implicit_contract","implicit":"tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb"}]';
    for (const [code, body] of [[404, "[]"], [500, empty]] as const) {
      calls = [];
      answers["first.example"] = status(code, body);
      const node = nodeWithBackup([FIRST, SECOND]);
      await expect(node.getBlockHash()).rejects.toMatchObject({ status: code, body });
      expect(new Set(hostsAsked())).toEqual(new Set(["first.example"]));
    }
  });

  test("both down: the error says so", async () => {
    answers["first.example"] = status(500);
    answers["second.example"] = status(500);
    await expect(nodeWithBackup([FIRST, SECOND]).getBlockHash()).rejects.toMatchObject({ status: 500 });
  });
});
