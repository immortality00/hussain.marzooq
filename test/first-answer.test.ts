import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { firstAnswer, noAnswerReason } from "@/lib/server/first-answer";

// A read from a public service, asked again while nothing comes back: a lost connection costs 2.5 seconds, not the read.

const never = () => new Promise<Response>(() => {});
const after = (ms: number, text: string) => new Promise<Response>((resolve) => setTimeout(() => resolve(new Response(text)), ms));
const failure = (code: string) => Object.assign(new TypeError("fetch failed"), { cause: { code } });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("firstAnswer", () => {
  test("an answer that comes is asked for once", async () => {
    const ask = vi.fn(async () => new Response("first"));
    expect(await (await firstAnswer(ask, 10_000)).text()).toBe("first");
    expect(ask).toHaveBeenCalledTimes(1);
  });

  test("a lost connection: asked again after 2.5 seconds, and that answer counts", async () => {
    const ask = vi.fn<(signal: AbortSignal) => Promise<Response>>().mockImplementationOnce(never).mockImplementationOnce(() => after(300, "second"));
    const read = firstAnswer(ask, 10_000);
    await vi.advanceTimersByTimeAsync(2_400);
    expect(ask).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(500);
    expect(await (await read).text()).toBe("second");
    expect(ask).toHaveBeenCalledTimes(2);
  });

  test("a slow answer still counts, even while a later try gets nothing", async () => {
    const ask = vi.fn<(signal: AbortSignal) => Promise<Response>>().mockImplementationOnce(() => after(8_000, "slow")).mockImplementation(never);
    const read = firstAnswer(ask, 10_000);
    await vi.advanceTimersByTimeAsync(8_100);
    expect(await (await read).text()).toBe("slow");
    expect(ask).toHaveBeenCalledTimes(3);
  });

  test("a refused connection is asked again at once, not after 2.5 seconds", async () => {
    const ask = vi
      .fn<(signal: AbortSignal) => Promise<Response>>()
      .mockRejectedValueOnce(failure("ECONNRESET"))
      .mockImplementationOnce(async () => new Response("second"));
    const read = firstAnswer(ask, 10_000);
    await vi.advanceTimersByTimeAsync(300);
    expect(await (await read).text()).toBe("second");
  });

  test("three tries that all fail give the last one's reason, with the network's code", async () => {
    const ask = vi
      .fn<(signal: AbortSignal) => Promise<Response>>()
      .mockRejectedValueOnce(failure("ECONNRESET"))
      .mockRejectedValueOnce(failure("ENOTFOUND"))
      .mockRejectedValueOnce(failure("UND_ERR_CONNECT_TIMEOUT"));
    const reason = firstAnswer(ask, 10_000).then(() => "answered", noAnswerReason);
    await vi.advanceTimersByTimeAsync(600);
    expect(await reason).toBe("fetch failed (UND_ERR_CONNECT_TIMEOUT)");
    expect(ask).toHaveBeenCalledTimes(3);
  });

  test("every try stops when the whole wait is over", async () => {
    const signals: AbortSignal[] = [];
    void firstAnswer((signal) => (signals.push(signal), never()), 10_000).catch(() => {});
    await vi.advanceTimersByTimeAsync(5_100);
    expect(signals).toHaveLength(3);
    expect(new Set(signals).size).toBe(1);
  });
});
