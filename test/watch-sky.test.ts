import type { Db } from "mongodb";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { blobs, resetMemoryBlobs } from "@/test/support/memory-blobs";
import { memory, memoryDb, resetMemoryDb } from "@/test/support/memory-db";
import { findingLinks, findingSeverity } from "@/lib/alerts";
import { skyPicture } from "@/lib/sky/message";
import { hourKey } from "@/lib/sky/pace";
import type { World } from "@/lib/sky/world";

// The weather "Celestial Dance" and "Happy New Year" show, every 10 minutes: the world's file, the pace, and the address itself.

const { reads } = vi.hoisted(() => ({ reads: { airports: vi.fn(), lightning: vi.fn(), observers: vi.fn() } }));
vi.mock("@netlify/blobs", async () => (await import("@/test/support/memory-blobs")).memoryBlobs);
vi.mock("@/lib/server/sky/airports", () => ({ readAirports: reads.airports }));
vi.mock("@/lib/server/sky/lightning", () => ({ readLightning: reads.lightning }));
vi.mock("@/lib/server/sky/observers", () => ({ readObservers: reads.observers }));

import { checkSky } from "@/lib/server/watch/sky";

const NOW = Date.parse("2026-12-29T18:10:00Z");
const MIN = 60_000;
const HOUR = 60 * MIN;
const report = { lat: 25.25, lon: 55.36, at: NOW - MIN, kind: "haze", cloud: 0.2, wind: 4, windFrom: 300, flashes: 0 };
const picture = () => new Response(skyPicture({ lat: 40, lon: -83, kind: "sky", cloud: 0, wind: 0, windFrom: 0, flashes: 0, next: 30 }), { headers: { "content-type": "image/svg+xml" } });

const run = async (now = NOW) => {
  const result = await checkSky(memoryDb as unknown as Db, new Date(now));
  return result.ok ? result.findings : result.error;
};
const world = () => JSON.parse(blobs.files.get("sky/world.json") ?? "null") as World | null;
const record = () => memory.collections.watch_state?.find((doc) => doc._id === "sky") as { hours: Record<string, number>; pace: number; paceSince: number } | undefined;
const leaveMarks = (hour: string, count: number) => {
  for (let i = 0; i < count; i++) blobs.files.set(`sky/asks/${hour}/${i}`, "1");
};
/** The address answers, and says how old the file it found is. */
const seen = (minutes: string) => {
  const answer = picture();
  answer.headers.set("x-sky-file-minutes", minutes);
  vi.mocked(fetch).mockResolvedValue(answer);
};

beforeEach(() => {
  resetMemoryBlobs();
  resetMemoryDb();
  reads.airports.mockReset().mockResolvedValue([report]);
  reads.lightning.mockReset().mockResolvedValue([5]);
  reads.observers.mockReset().mockResolvedValue({ looks: [{ lat: 25.25, lon: 55.33, at: NOW - 10 * MIN, eighths: 6 }], readTo: NOW - 5 * MIN });
  vi.stubGlobal("fetch", vi.fn(async () => picture()));
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const LOST = {
  key: "sky:weather",
  title: "Two artworks have lost their weather",
  text: "“Celestial Dance” and “Happy New Year” show a calm sky until it's back. Everything else in them still works.",
  solved: { title: "Two artworks have their weather again", text: "“Celestial Dance” and “Happy New Year” show everyone their own sky." },
};
const FORECAST_ONLY = {
  key: "sky:weather",
  title: "The airports' weather reports are missing",
  text: "Until they're back, “Celestial Dance” and “Happy New Year” show the weather forecast, so their sky can differ from the real one.",
  solved: { title: "The airports' weather reports are back", text: "“Celestial Dance” and “Happy New Year” show everyone's real sky again." },
};

describe("the world's weather", () => {
  test("is written for everyone, then asked for at the address, as the artworks ask", async () => {
    expect(await run()).toEqual([]);
    expect(world()).toMatchObject({ at: NOW, pace: 30, lightning: [5], lightningAt: NOW });
    expect(vi.mocked(fetch).mock.calls[0]![0]).toBe("https://hussain.art/sky/now.svg?z=Asia%2FDubai&o=240&n=9");
  });

  test("without the satellite the airports are enough, and old lightning isn't shown", async () => {
    await run();
    reads.lightning.mockRejectedValue(new Error("no picture"));
    expect(await run(NOW + 10 * MIN)).toEqual([]);
    expect(world()).toMatchObject({ at: NOW + 10 * MIN, lightning: [], lightningAt: 0 });
  });

  test("what people saw stays for four hours, and only what came since is read", async () => {
    await run();
    expect(reads.observers).toHaveBeenLastCalledWith(0, NOW);
    expect(world()).toMatchObject({ looks: [2525, 5533, 10, 6], looksReadTo: NOW - 5 * MIN });
    reads.observers.mockRejectedValue(new Error("the weather stations' service answered 503"));
    expect(await run(NOW + 10 * MIN)).toEqual([]);
    expect(reads.observers).toHaveBeenLastCalledWith(NOW - 5 * MIN, NOW + 10 * MIN);
    expect(world()).toMatchObject({ at: NOW + 10 * MIN, looks: [2525, 5533, 20, 6], looksReadTo: NOW - 5 * MIN });
    await run(NOW + 231 * MIN);
    expect(world()?.looks).toEqual([]);
  });

  test("when the airports don't answer the last reports stay, and an hour and a half later it says so", async () => {
    await run();
    reads.airports.mockRejectedValue(new Error("the airports' weather service answered 503"));
    reads.lightning.mockResolvedValue([9]);
    expect(await run(NOW + 80 * MIN)).toEqual([]);
    expect(world()).toMatchObject({ at: NOW, lightning: [9], lightningAt: NOW + 80 * MIN });
    expect(await run(NOW + 91 * MIN)).toEqual([{ ...FORECAST_ONLY, detail: "The airports' weather service doesn't answer: the airports' weather service answered 503. The site keeps trying." }]);
  });

  test("a first run that reads nothing says so too, whatever the address finds", async () => {
    reads.airports.mockRejectedValue(new Error("offline"));
    seen("none");
    expect(await run()).toEqual([{ ...FORECAST_ONLY, detail: "The airports' weather service doesn't answer: offline. The site keeps trying." }]);
    expect(world()).toBeNull();
  });
});

describe("the address", () => {
  test.each([
    ["an error", () => new Response("busy", { status: 503 }), "answered 503."],
    ["a page", () => new Response("<html></html>", { headers: { "content-type": "text/html" } }), "didn't answer with a picture."],
    ["another picture", () => new Response('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="150"/>', { headers: { "content-type": "image/svg+xml" } }), "answered with a picture they can't read."],
    ["nothing", () => { throw new Error("timed out"); }, "didn't answer: timed out."],
  ])("%s there is an alert that says what came", async (_, answer, said) => {
    vi.mocked(fetch).mockImplementation(async () => answer());
    expect(await run()).toEqual([{ ...LOST, detail: `https://hussain.art/sky/now.svg ${said}` }]);
  });

  test.each([
    ["none", "it finds none"],
    ["95", "its copy is 95 minutes old"],
  ])("that doesn't see the airports' reports the site has is an alert (%s)", async (minutes, said) => {
    seen(minutes);
    expect(await run()).toEqual([{ ...FORECAST_ONLY, detail: `https://hussain.art/sky/now.svg doesn't see the airports' reports the site has (${said}).` }]);
  });

  test("a few minutes behind is fine", async () => {
    seen("12");
    expect(await run()).toEqual([]);
  });

  test("its alert needs a look and opens the log of what the address answered", () => {
    expect(findingSeverity("sky:weather")).toBe("warning");
    expect(findingLinks("sky:weather")).toEqual([{ label: "Open the weather's log in Netlify", href: "https://app.netlify.com/projects/hussain-marzooq/edge-functions" }]);
  });
});

describe("how often every copy asks", () => {
  test("the marks of full hours are counted once and cleared; this hour's wait", async () => {
    leaveMarks("2026-12-29T17", 3);
    leaveMarks("2026-12-29T16", 1);
    leaveMarks("2026-12-29T18", 2);
    await run();
    expect(record()).toEqual({ _id: "sky", hours: { "2026-12-29T17": 3, "2026-12-29T16": 1 }, pace: 30, paceSince: 0 });
    expect([...blobs.files.keys()].filter((key) => key.includes("asks/"))).toEqual(["sky/asks/2026-12-29T18/0", "sky/asks/2026-12-29T18/1"]);
    leaveMarks("2026-12-29T17", 1);
    await run(NOW + 10 * MIN);
    expect(record()!.hours["2026-12-29T17"]).toBe(4);
  });

  test("a mark that can't be cleared is counted later, not twice", async () => {
    leaveMarks("2026-12-29T17", 2);
    blobs.keepsFailing.add("asks/2026-12-29T17/1");
    await run();
    expect(record()!.hours).toEqual({ "2026-12-29T17": 1 });
    blobs.keepsFailing.clear();
    await run(NOW + 10 * MIN);
    expect(record()!.hours).toEqual({ "2026-12-29T17": 2 });
  });

  test("hours older than 35 days leave the record", async () => {
    memory.collections.watch_state = [{ _id: "sky", hours: { "2026-11-20T10": 4, "2026-12-01T10": 5 }, pace: 30, paceSince: 0 }];
    await run();
    expect(record()!.hours).toEqual({ "2026-12-01T10": 5 });
  });

  test("too many copies: every one is told to ask less often, and he is told why", async () => {
    for (let back = 1; back <= 6; back++) leaveMarks(hourKey(NOW - back * HOUR), 40);
    const pace = (every: string) => ({
      key: "sky:pace",
      title: "Two artworks look at the sky less often",
      text: `So many copies of “Celestial Dance” and “Happy New Year” are open that they would pass Netlify's free limit this month. Each one now looks at its sky every ${every}, not every 30 minutes. You don't have to do anything.`,
      solved: { title: "Two artworks are back to their usual pace", text: "Every open copy looks at its sky every 30 minutes again." },
    });
    expect(await run()).toEqual([pace("hour")]);
    expect(world()!.pace).toBe(60);
    expect(record()).toMatchObject({ pace: 60, paceSince: NOW });
    expect(await run(NOW + 10 * MIN)).toEqual([pace("hour")]);
    expect(record()!.paceSince).toBe(NOW);
    expect(await run(NOW + 3 * HOUR)).toEqual([pace("3 hours")]);

    // A quiet day later it goes back a step at a time.
    expect(await run(NOW + 27 * HOUR)).toEqual([pace("hour")]);
    expect(await run(NOW + 51 * HOUR)).toEqual([]);
    expect(world()!.pace).toBe(30);
  });
});
