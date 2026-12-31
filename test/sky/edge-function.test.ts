import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { blobs, resetMemoryBlobs } from "@/test/support/memory-blobs";
import { placeCell, readSkyPicture } from "@/lib/sky/message";
import { packWorld } from "@/lib/sky/world";

// https://hussain.art/sky/now.svg, run as Netlify runs it: a request, the connection's place, the stored files.

vi.mock("@netlify/blobs", async () => (await import("@/test/support/memory-blobs")).memoryBlobs);

type Edge = typeof import("@/netlify/edge-functions/sky");
const NOW = new Date("2026-12-29T18:00:00Z");
const MIN = 60_000;
const DUBAI = { latitude: 25.2, longitude: 55.3 };
const DESERT = { latitude: 21.6, longitude: 54.1 };

let edge: Edge;
let later: Promise<unknown>[];
const ask = async (query = "z=Asia%2FDubai&o=240&n=1", geo: object | undefined = DUBAI) => {
  const response = await edge.default(new Request(`https://hussain.art/sky/now.svg?${query}`), { geo, waitUntil: (work) => void later.push(work) });
  await Promise.all(later);
  return { response, sky: readSkyPicture(await response.text()) };
};
const saveWorld = (at = NOW.getTime(), more = {}) =>
  blobs.files.set("sky/world.json", JSON.stringify({ ...packWorld({ at, pace: 30, lightning: [], lightningAt: at, reports: [{ lat: 25.25, lon: 55.36, at: at - MIN, kind: "haze", cloud: 0.2, wind: 4, windFrom: 300, flashes: 0 }] }), ...more }));
const forecast = (symbol: string, layers = {}) => ({
  properties: { timeseries: [17, 18, 19, 20, 21, 22, 23].map((hour) => ({ time: `2026-12-29T${hour}:00:00Z`, data: { instant: { details: { cloud_area_fraction: 90, wind_speed: 7.6, wind_from_direction: 44, ...layers } }, next_1_hours: { summary: { symbol_code: hour === 19 ? "fog" : symbol } } } })) },
});

// The function keeps the last file it read, so each test runs a fresh one.
beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.resetModules();
  resetMemoryBlobs();
  later = [];
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(forecast("lightrainshowers_night"))));
  edge = await import("@/netlify/edge-functions/sky");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the sky picture", () => {
  test("holds the viewer's weather, for any page to load, kept by nobody but the viewer's own browser", async () => {
    saveWorld();
    const { response, sky } = await ask();
    expect(response.status).toBe(200);
    expect(sky).toEqual({ lat: 25, lon: 55.5, kind: "haze", cloud: 0.2, wind: 4, windFrom: 315, flashes: 0, next: 15 });
    expect(Object.fromEntries(response.headers)).toEqual({
      "content-type": "image/svg+xml",
      "cache-control": "private, max-age=840",
      "cross-origin-resource-policy": "cross-origin",
      "access-control-allow-origin": "*",
      "content-security-policy": "default-src 'none'",
      "x-content-type-options": "nosniff",
      "x-robots-tag": "noindex",
      "x-sky-from": "airport",
      "x-sky-look": "none",
      "x-sky-file-minutes": "0",
    });
    expect([...blobs.files.keys()]).toEqual(["sky/world.json", `sky/places/${placeCell({ lat: 25.2, lon: 55.3 })}.json`]);
  });

  test("follows what a person at the airport saw of the sky", async () => {
    saveWorld(undefined, { looks: [2525, 5533, 60, 6] });
    const { response, sky } = await ask();
    expect(sky).toMatchObject({ kind: "haze", cloud: 0.6 });
    expect(response.headers.get("x-sky-look")).toBe("6/8");
  });

  test("is the device's own city when it says its connection is somewhere else", async () => {
    saveWorld();
    const amsterdam = { latitude: 52.4, longitude: 4.9 };
    expect((await ask("z=Asia%2FDubai&o=240&n=1", amsterdam)).sky).toMatchObject({ lat: 52.5, lon: 5 });
    const { response, sky } = await ask("z=Asia%2FDubai&o=240&n=1&w=z", amsterdam);
    expect(sky).toMatchObject({ lat: 25.5, lon: 55.5, kind: "haze" });
    expect(response.headers.get("x-sky-from")).toBe("airport");
  });

  test("reads the world's file once in four minutes, and keeps the last good one", async () => {
    saveWorld();
    await ask();
    blobs.files.set("sky/world.json", '{"at":"broken"}');
    expect((await ask()).sky?.kind).toBe("haze");
    vi.setSystemTime(NOW.getTime() + 5 * MIN);
    expect((await ask()).sky?.kind).toBe("haze");
    blobs.down = new Error("no store");
    vi.setSystemTime(NOW.getTime() + 10 * MIN);
    expect((await ask()).sky?.kind).toBe("haze");
  });

  test("a file that isn't there yet is found within half a minute", async () => {
    expect((await ask()).sky?.kind).toBe("drizzle");
    saveWorld();
    vi.setSystemTime(NOW.getTime() + 10_000);
    expect((await ask()).sky?.kind).toBe("drizzle");
    vi.setSystemTime(NOW.getTime() + 21_000);
    expect((await ask()).sky?.kind).toBe("haze");
  });

  test("a copy near the visitor that is missing or old is passed over for the store's own file", async () => {
    saveWorld(NOW.getTime() - 5 * MIN);
    blobs.copies.set("sky/world.json", null);
    const missing = await ask();
    expect(missing.sky?.kind).toBe("haze");
    expect([missing.response.headers.get("x-sky-from"), missing.response.headers.get("x-sky-file-minutes")]).toEqual(["airport", "5"]);

    vi.setSystemTime(NOW.getTime() + 40 * MIN);
    blobs.copies.set("sky/world.json", blobs.files.get("sky/world.json")!);
    saveWorld(NOW.getTime() + 38 * MIN);
    expect((await ask()).response.headers.get("x-sky-file-minutes")).toBe("2");
  });

  test("an old copy never replaces a newer file it already read", async () => {
    saveWorld();
    await ask();
    vi.setSystemTime(NOW.getTime() + 5 * MIN);
    saveWorld(NOW.getTime() - 60 * MIN);
    expect((await ask()).response.headers.get("x-sky-file-minutes")).toBe("5");
  });

  test("with nothing to read it is a calm sky at the right place, never an error, and not kept", async () => {
    blobs.down = new Error("no store");
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    const { response, sky } = await ask();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(sky).toEqual({ lat: 25, lon: 55.5, kind: "sky", cloud: 0.2, wind: 3, windFrom: 315, flashes: 0, next: 5 });
  });
});

describe("clouds no airport reports", () => {
  test("a sky full of high clouds over a clear report: covered, though not as a closed sky", async () => {
    saveWorld();
    vi.mocked(fetch).mockResolvedValueOnce(Response.json(forecast("partlycloudy_night", { cloud_area_fraction_low: 0, cloud_area_fraction_medium: 0, cloud_area_fraction_high: 97 })));
    const { response, sky } = await ask();
    expect(sky).toMatchObject({ kind: "haze", cloud: 0.7, wind: 4 });
    expect(response.headers.get("x-sky-from")).toBe("airport");
  });

  test("low clouds in the forecast never cover a sky the airport sees open; middle ones do", async () => {
    saveWorld();
    vi.mocked(fetch).mockResolvedValueOnce(Response.json(forecast("cloudy", { cloud_area_fraction_low: 100, cloud_area_fraction_medium: 0, cloud_area_fraction_high: 0 })));
    expect((await ask()).sky?.cloud).toBe(0.2);
    vi.mocked(fetch).mockResolvedValueOnce(Response.json(forecast("cloudy", { cloud_area_fraction_low: 0, cloud_area_fraction_medium: 100, cloud_area_fraction_high: 0 })));
    vi.setSystemTime(NOW.getTime() + 181 * MIN);
    saveWorld(NOW.getTime() + 180 * MIN);
    expect((await ask()).sky?.cloud).toBe(1);
  });

  test("a forecast kept before the heights were read is asked for again, and an empty one is never kept", async () => {
    saveWorld();
    const key = `sky/places/${placeCell({ lat: 25.2, lon: 55.3 })}.json`;
    blobs.files.set(key, JSON.stringify({ askedAt: NOW.getTime() - MIN, hours: [{ at: NOW.getTime(), weather: { kind: "sky", cloud: 0 } }] }));
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ properties: { timeseries: [] } }));
    expect((await ask()).sky?.cloud).toBe(0.2);
    expect(blobs.files.get(key)).not.toContain('"hours":[]');
    await ask();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(blobs.files.get(key)).toContain('"above"');
  });
});

describe("where no airport is near", () => {
  test("MET Norway is asked about the half-degree square, once in three hours for everyone there", async () => {
    saveWorld();
    const { sky } = await ask("n=1", DESERT);
    expect(sky).toMatchObject({ lat: 21.5, lon: 54, kind: "drizzle", cloud: 0.9, wind: 8, windFrom: 45 });
    const [address, options] = vi.mocked(fetch).mock.calls[0]!;
    expect(address).toBe("https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=21.5&lon=54.0");
    expect(new Headers(options!.headers).get("user-agent")).toBe("hussain.art/sky (https://hussain.art/privacy)");
    expect(blobs.files.has(`sky/places/${placeCell({ lat: 21.5, lon: 54 })}.json`)).toBe(true);

    // A neighbour an hour later: the next hour of the same forecast, no new question.
    vi.setSystemTime(NOW.getTime() + 70 * MIN);
    expect((await ask("n=1", { latitude: 21.4, longitude: 54.2 })).sky?.kind).toBe("fog");
    expect(fetch).toHaveBeenCalledTimes(1);
    vi.setSystemTime(NOW.getTime() + 181 * MIN);
    await ask("n=1", DESERT);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  test("a refusal or nonsense from it is a calm sky, asked again soon", async () => {
    saveWorld();
    for (const answer of [new Response("busy", { status: 429 }), new Response("<html>"), Response.json({ properties: {} }), Response.json(null)]) {
      vi.mocked(fetch).mockResolvedValueOnce(answer);
      blobs.files.forEach((_, key) => key.startsWith("sky/places/") && blobs.files.delete(key));
      expect((await ask("n=1", DESERT)).sky).toMatchObject({ lat: 21.5, lon: 54, kind: "sky", next: 5 });
    }
  });
});

describe("counting", () => {
  test("one question in a hundred leaves a mark with its hour and nothing about who asked", async () => {
    saveWorld();
    vi.mocked(Math.random).mockReturnValue(0.0099);
    await ask();
    const marks = [...blobs.files].filter(([key]) => key.startsWith("sky/asks/"));
    expect(marks).toHaveLength(1);
    expect(marks[0]![0]).toMatch(/^sky\/asks\/2026-12-29T18\/[0-9a-f-]{36}$/);
    expect(marks[0]![1]).toBe("1");
  });

  test("a mark that can't be kept changes nothing for the viewer", async () => {
    saveWorld();
    await ask();
    vi.mocked(Math.random).mockReturnValue(0);
    blobs.down = new Error("full");
    expect((await ask()).response.status).toBe(200);
  });
});

describe("hostile questions", () => {
  test("nothing sent from outside is trusted, echoed or able to break it", async () => {
    saveWorld();
    const long = "A".repeat(20_000);
    for (const query of ["", "z=<script>&o=<svg>&n=-1", `z=${long}&o=${long}&n=${long}`, "z=%00&o=NaN&n=1e9", "z=%E0%A4%A", "z=Asia/Dubai&z=x&lat=1&lon=2", "z=constructor&o=Infinity"]) {
      const { response, sky } = await ask(query, undefined);
      expect(response.status, query.slice(0, 40)).toBe(200);
      expect(sky, query.slice(0, 40)).not.toBeNull();
    }
    // Only the one real time zone leads to a question elsewhere, about its own square: never a place the visitor names.
    expect(vi.mocked(fetch).mock.calls.map(([address]) => address)).toEqual(["https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=25.0&lon=55.5"]);
  });

  test("is bounded a connection, and answers only its own address", () => {
    expect(edge.config).toEqual({ path: "/sky/now.svg", method: "GET", rateLimit: { windowLimit: 10, windowSize: 180, aggregateBy: ["ip", "domain"] } });
  });
});
