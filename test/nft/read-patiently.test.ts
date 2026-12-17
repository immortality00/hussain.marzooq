import { afterEach, describe, expect, it, vi } from "vitest";
import { ReadFailure, readHoldings, readPatiently } from "@/lib/client/nft-public-api";

const late = () => new ReadFailure("The chain can't be read right now. Try again shortly.", true);
const noWait = () => Promise.resolve();

describe("readPatiently", () => {
  it("answers at once when the first read does", async () => {
    const read = vi.fn().mockResolvedValue("ok");
    const wait = vi.fn<(ms: number) => Promise<void>>(noWait);
    await expect(readPatiently(read, () => true, wait)).resolves.toBe("ok");
    expect(read).toHaveBeenCalledTimes(1);
    expect(wait).not.toHaveBeenCalled();
  });

  it("asks again after 3 s and after 8 s when the answer came late", async () => {
    const read = vi.fn().mockRejectedValueOnce(late()).mockRejectedValueOnce(late()).mockResolvedValue("ok");
    const wait = vi.fn<(ms: number) => Promise<void>>(noWait);
    await expect(readPatiently(read, () => true, wait)).resolves.toBe("ok");
    expect(read).toHaveBeenCalledTimes(3);
    expect(wait.mock.calls.map(([ms]) => ms)).toEqual([3_000, 8_000]);
  });

  it("gives up after the second retry with the last answer's words", async () => {
    const read = vi.fn().mockRejectedValue(late());
    await expect(readPatiently(read, () => true, noWait)).rejects.toThrow("The chain can't be read right now");
    expect(read).toHaveBeenCalledTimes(3);
  });

  it("never asks again after a refusal or an unknown error", async () => {
    const refused = vi.fn().mockRejectedValue(new ReadFailure("Use a Tezos wallet address.", false));
    await expect(readPatiently(refused, () => true, noWait)).rejects.toThrow("Use a Tezos wallet address.");
    expect(refused).toHaveBeenCalledTimes(1);
    const broken = vi.fn().mockRejectedValue(new Error("boom"));
    await expect(readPatiently(broken, () => true, noWait)).rejects.toThrow("boom");
    expect(broken).toHaveBeenCalledTimes(1);
  });

  it("stops once the page no longer wants the answer", async () => {
    let live = true;
    const read = vi.fn().mockRejectedValue(late());
    const wait = vi.fn(async () => {
      live = false;
    });
    await expect(readPatiently(read, () => live, wait)).rejects.toThrow();
    expect(read).toHaveBeenCalledTimes(1);
  });
});

describe("the site's answers, as reads see them", () => {
  afterEach(() => vi.unstubAllGlobals());

  const answer = (status: number, body: unknown) => vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status })));

  it("counts a chain read that failed (502) as late, with the site's words", async () => {
    answer(502, { ok: false, error: "The chain can't be read right now. Try again shortly." });
    const failure = await readHoldings("tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq").catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ReadFailure);
    expect(failure).toMatchObject({ late: true, message: "The chain can't be read right now. Try again shortly." });
  });

  it("counts a refusal (400, 429) as final", async () => {
    answer(400, { ok: false, error: "Use a Tezos wallet address." });
    await expect(readHoldings("x")).rejects.toMatchObject({ late: false, message: "Use a Tezos wallet address." });
    answer(429, { ok: false, error: "Too many requests. Try again shortly." });
    await expect(readHoldings("x")).rejects.toMatchObject({ late: false });
  });

  it("counts no answer at all as late", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    await expect(readHoldings("tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq")).rejects.toMatchObject({ late: true, message: "The site didn't answer. Try again." });
  });
});
