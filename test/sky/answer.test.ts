import { describe, expect, test, vi } from "vitest";
import { answerSky, nextQuestion, placeOf } from "@/lib/sky/answer";
import type { Hour } from "@/lib/sky/forecast";
import { packWorld, type World } from "@/lib/sky/world";
import { ZONE_PLACES } from "@/lib/sky/zones";

const NOW = Date.parse("2026-12-29T18:00:00Z");
const DUBAI = { lat: 25.25, lon: 55.36, at: NOW - 60_000, kind: "haze" as const, cloud: 0.2, wind: 4, windFrom: 300, flashes: 0 };
const world = (pace = 30, at = NOW): World => packWorld({ at, pace, reports: [{ ...DUBAI, at: at - 60_000 }], lightning: [], lightningAt: at });
const snow: Hour = { at: NOW, above: 1, weather: { kind: "snow", cloud: 1, wind: 2, windFrom: 0, flashes: 0 } };
const ask = (question: Partial<Parameters<typeof answerSky>[0]>, sources: { world?: World | null; forecast?: Hour | null } = {}) => {
  const forecast = vi.fn(async () => sources.forecast ?? null);
  const file = sources.world === undefined ? world() : sources.world;
  return answerSky({ geo: undefined, zone: null, offset: null, count: "1", ...question }, { world: async () => file, forecast }, NOW).then((answer) => ({ ...answer, forecast }));
};

describe("where the viewer is", () => {
  test("the connection's place comes first, then the device's time zone", () => {
    expect(placeOf({ geo: { latitude: 51.5, longitude: -0.1 }, zone: "Asia/Dubai", offset: "240" })).toEqual({ lat: 51.5, lon: -0.1, sure: true });
    expect(placeOf({ geo: undefined, zone: "Asia/Dubai", offset: "240" })).toEqual({ lat: 25.3, lon: 55.3, sure: true });
    expect(placeOf({ geo: {}, zone: "Asia/Dubai", offset: null }).sure).toBe(true);
  });

  test("a device that isn't where its connection is gets the sky over its own city", () => {
    const geo = { latitude: 52.4, longitude: 4.9 };
    expect(placeOf({ geo, zone: "Asia/Dubai", offset: "240", whose: "z" })).toEqual({ lat: 25.3, lon: 55.3, sure: true });
    for (const whose of [null, undefined, "", "Z", "zz", "geo"]) expect(placeOf({ geo, zone: "Asia/Dubai", offset: "240", whose })).toEqual({ lat: 52.4, lon: 4.9, sure: true });
    for (const zone of [null, "Mars/Base", "__proto__"]) expect(placeOf({ geo, zone, offset: "240", whose: "z" })).toEqual({ lat: 52.4, lon: 4.9, sure: true });
  });

  test("a place that can't be is none: missing, out of range, or the empty one off Africa", () => {
    for (const geo of [{ latitude: 0, longitude: 0 }, { latitude: 91, longitude: 0 }, { latitude: "x", longitude: 1 }, { latitude: null, longitude: null }, { latitude: NaN, longitude: 5 }, { latitude: 20 }]) {
      expect(placeOf({ geo, zone: "Europe/London", offset: "0" }), JSON.stringify(geo)).toEqual({ ...ZONE_PLACES.get("Europe/London"), sure: true });
    }
  });

  test("the clock alone gives a rough longitude and never more", () => {
    expect(placeOf({ geo: undefined, zone: "Mars/Base", offset: "240" })).toEqual({ lat: 30, lon: 60, sure: false });
    for (const offset of ["9999", "1e9", "-", "240; drop", "", null, "٢٤٠"]) expect(placeOf({ geo: undefined, zone: "__proto__", offset })).toEqual({ lat: 30, lon: 0, sure: false });
    expect(placeOf({ geo: undefined, zone: null, offset: "-999" }).lon).toBe(-180);
  });
});

describe("the answer", () => {
  test("is the nearest airport's weather, also when no forecast can be had", async () => {
    const { sky, known, from } = await ask({ zone: "Asia/Dubai" });
    expect(sky).toMatchObject({ lat: 25.3, lon: 55.3, kind: "haze", cloud: 0.2, next: 15 });
    expect([known, from]).toEqual([true, "airport"]);
  });

  // Dubai, 2026-12-30: every airport said CAVOK under a sky full of high clouds, and she showed a clear one.
  test("the clouds an airport doesn't report come from the forecast; everything else stays the airport's", async () => {
    const { sky, from } = await ask({ zone: "Asia/Dubai" }, { forecast: { ...snow, above: 0.7 } });
    expect(sky).toMatchObject({ kind: "haze", cloud: 0.7, wind: 4, windFrom: 300 });
    expect(from).toBe("airport");
    // Low clouds the airport doesn't see are the forecast's mistake, and clouds the airport sees are there.
    expect((await ask({ zone: "Asia/Dubai" }, { forecast: { ...snow, above: 0 } })).sky.cloud).toBe(0.2);
  });

  // Dubai, 2026-12-31 at 22:00: "CAVOK" at the airport, 98 % of high clouds in the forecast, and the person at the same
  // airport saw six eighths of the sky covered.
  test("what a person near there saw of the sky counts most", async () => {
    const seen = (eighths: number, minutesAgo = 60): World => packWorld({ at: NOW, pace: 30, reports: [{ ...DUBAI, kind: "sky", cloud: 0 }], looks: [{ lat: 25.25, lon: 55.33, at: NOW - minutesAgo * 60_000, eighths }], lightning: [], lightningAt: NOW });
    const above = { ...snow, above: 0.6 };
    const tonight = await ask({ zone: "Asia/Dubai" }, { world: seen(6), forecast: above });
    expect(tonight.sky).toMatchObject({ kind: "sky", wind: 4, windFrom: 300 });
    expect(tonight.sky.cloud).toBeCloseTo(0.705);
    expect([tonight.from, tonight.look]).toEqual(["airport", 0.75]);
    expect((await ask({ zone: "Asia/Dubai" }, { world: seen(0), forecast: above })).sky.cloud).toBeCloseTo(0.18);
    const old = await ask({ zone: "Asia/Dubai" }, { world: seen(6, 241), forecast: above });
    expect([old.sky.cloud, old.look]).toEqual([0.6, null]);
    // It corrects a forecast's clouds in the same way where no airport is near.
    const noAirport = { ...seen(8), reports: [] };
    expect((await ask({ zone: "Asia/Dubai" }, { world: noAirport, forecast: { ...snow, weather: { ...snow.weather, kind: "sky", cloud: 0 } } })).sky.cloud).toBeCloseTo(0.7);
  });

  test("clouds the airport sees now are there, whatever a person saw hours ago", async () => {
    const file = packWorld({ at: NOW, pace: 30, reports: [{ ...DUBAI, kind: "rain", cloud: 0.8 }], looks: [{ lat: 25.25, lon: 55.33, at: NOW - 170 * 60_000, eighths: 1 }], lightning: [], lightningAt: NOW });
    expect((await ask({ zone: "Asia/Dubai" }, { world: file })).sky).toMatchObject({ kind: "rain", cloud: 0.8 });
  });

  test("where no airport is near it is the forecast; without one, an airport farther away", async () => {
    const muscatRoad = { latitude: 24.4, longitude: 57 };
    expect((await ask({ geo: muscatRoad }, { forecast: snow })).sky.kind).toBe("snow");
    expect((await ask({ geo: muscatRoad })).sky.kind).toBe("haze");
  });

  test("with no weather at all it is a calm sky at the right place, asked again soon", async () => {
    const { sky, known } = await ask({ geo: { latitude: -60, longitude: -120 } });
    expect(sky).toEqual({ lat: -60, lon: -120, kind: "sky", cloud: 0.15, wind: 3, windFrom: 300, flashes: 0, next: 5 });
    expect(known).toBe(false);
    expect((await ask({ zone: "Asia/Dubai" }, { world: null })).sky.next).toBe(5);
    expect((await ask({ zone: "Asia/Dubai" }, { world: null, forecast: snow })).known).toBe(true);
  });

  test("a place guessed from the clock gets a calm sky, not a stranger's weather, and no forecast is asked for", async () => {
    const { sky, known, forecast } = await ask({ offset: "240" }, { forecast: snow });
    expect(sky).toMatchObject({ kind: "sky", lon: 60, next: 15 });
    expect(known).toBe(true);
    expect(forecast).not.toHaveBeenCalled();
  });
});

describe("when to ask again", () => {
  test("every 15 minutes in the first hour, then every 30", () => {
    expect([1, 4, 5, 99].map((count) => nextQuestion(count, 30, true))).toEqual([15, 15, 30, 30]);
  });

  test("without weather: soon, then every 15 minutes", () => {
    expect([1, 3, 4, 50].map((count) => nextQuestion(count, 30, false))).toEqual([5, 5, 15, 15]);
  });

  test("a slower pace from the site holds for everyone at once", () => {
    for (const known of [true, false]) expect([1, 9].map((count) => nextQuestion(count, 180, known))).toEqual([180, 180]);
  });

  test("a count that isn't one is the first", async () => {
    for (const count of [null, "", "-4", "x", "1e3", "99999999"]) expect((await ask({ zone: "Asia/Dubai", count })).sky.next).toBe(15);
    expect((await ask({ zone: "Asia/Dubai", count: "5" })).sky.next).toBe(30);
  });
});
