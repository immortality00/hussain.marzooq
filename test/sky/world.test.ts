import { describe, expect, test } from "vitest";
import { placeCell, type Weather } from "@/lib/sky/message";
import { distanceKm, isWorld, lightningAt, nearestLook, nearestReport, packWorld, withEarlier, withLightning, type Look, type Report } from "@/lib/sky/world";

const NOW = Date.parse("2026-12-29T18:00:00Z");
const MIN = 60_000;
const report = (lat: number, lon: number, more: Partial<Report> = {}): Report => ({ lat, lon, at: NOW - 10 * MIN, kind: "sky", cloud: 0.2, wind: 4, windFrom: 300, flashes: 0, ...more });
const world = (reports: Report[], lightning: number[] = [], lightningAt = NOW) => packWorld({ at: NOW, pace: 30, reports, lightning, lightningAt });

describe("the world's file", () => {
  test("gives the nearest airport's report, within reach", () => {
    const file = world([report(25.25, 55.36, { kind: "haze" }), report(24.43, 54.65, { kind: "fog" }), report(51.47, -0.46, { kind: "rain", cloud: 1, wind: 9.4, windFrom: 225 })]);
    expect(nearestReport(file, { lat: 25.2, lon: 55.3 }, 75, NOW)?.kind).toBe("haze");
    expect(nearestReport(file, { lat: 24.5, lon: 54.4 }, 75, NOW)?.kind).toBe("fog");
    expect(nearestReport(file, { lat: 51.5, lon: -0.1 }, 75, NOW)).toEqual({ kind: "rain", cloud: 1, wind: 9, windFrom: 225, flashes: 0 });
    expect(nearestReport(file, { lat: 23.6, lon: 58.4 }, 75, NOW)).toBeNull();
    expect(nearestReport(file, { lat: 23.6, lon: 58.4 }, 400, NOW)?.kind).toBe("haze");
  });

  // 2026-12-29: twice, round the half hour, a file came without any airport of the Emirates.
  test("an airport the new file misses keeps its last report until it is two hours old", () => {
    const last = packWorld({ at: NOW - 10 * MIN, pace: 30, lightning: [], lightningAt: 0, reports: [report(25.25, 55.36, { at: NOW - 40 * MIN, kind: "haze" }), report(51.47, -0.46, { at: NOW - 40 * MIN, kind: "rain" }), report(1, 1, { at: NOW - 121 * MIN })] });
    const file = withEarlier(world([report(51.47, -0.46, { kind: "fog" })]), last);
    expect(nearestReport(file, { lat: 25.2, lon: 55.3 }, 75, NOW)?.kind).toBe("haze");
    expect(nearestReport(file, { lat: 25.2, lon: 55.3 }, 75, NOW + 81 * MIN)).toBeNull();
    expect(nearestReport(file, { lat: 51.5, lon: -0.1 }, 75, NOW)?.kind).toBe("fog");
    expect(file.reports).toHaveLength(2 * 8);
    expect(file.at).toBe(NOW);
    expect(isWorld(file)).toBe(true);
    // Ten minutes later again: its age goes on counting.
    expect(withEarlier({ ...world([]), at: NOW + 90 * MIN }, file).reports).toHaveLength(8);
    expect(withEarlier(world([]), null).reports).toEqual([]);
  });

  test("an airport's newest report stays when the new file holds an older one", () => {
    const last = world([report(25.25, 55.36, { at: NOW - 5 * MIN, kind: "haze" })]);
    expect(nearestReport(withEarlier(world([report(25.25, 55.36, { at: NOW - 60 * MIN })]), last), { lat: 25.2, lon: 55.3 }, 75, NOW)?.kind).toBe("haze");
  });

  test("a report is used for two hours, counted from when it was made", () => {
    const file = world([report(25.25, 55.36, { at: NOW - 70 * MIN })]);
    expect(nearestReport(file, { lat: 25.2, lon: 55.3 }, 75, NOW + 49 * MIN)).not.toBeNull();
    expect(nearestReport(file, { lat: 25.2, lon: 55.3 }, 75, NOW + 51 * MIN)).toBeNull();
  });

  test("a farther fresh report beats a nearer old one", () => {
    const file = world([report(25.25, 55.36, { at: NOW - 130 * MIN, kind: "dust" }), report(25.33, 55.52, { kind: "haze" })]);
    expect(nearestReport(file, { lat: 25.2, lon: 55.3 }, 75, NOW)?.kind).toBe("haze");
  });

  const looked = (looks: Look[], at = NOW) => packWorld({ at, pace: 30, reports: [], looks, looksReadTo: at, lightning: [], lightningAt: at });
  const DUBAI = { lat: 25.2, lon: 55.3 };

  test("the nearest person's look at the sky counts for four hours", () => {
    const file = looked([{ lat: 25.25, lon: 55.33, at: NOW - 60 * MIN, eighths: 6 }, { lat: 25.33, lon: 55.52, at: NOW - 60 * MIN, eighths: 7 }, { lat: 51.48, lon: -0.45, at: NOW, eighths: 8 }]);
    expect(nearestLook(file, DUBAI, 75, NOW)).toBe(0.75);
    expect(nearestLook(file, { lat: 25.4, lon: 55.6 }, 75, NOW)).toBe(0.875);
    expect(nearestLook(file, { lat: 23.6, lon: 58.4 }, 75, NOW)).toBeNull();
    expect(nearestLook(file, DUBAI, 75, NOW + 179 * MIN)).toBe(0.75);
    expect(nearestLook(file, DUBAI, 75, NOW + 181 * MIN)).toBeNull();
  });

  test("a look stays in the file until a newer one comes or it is four hours old", () => {
    const first = looked([{ lat: 25.25, lon: 55.33, at: NOW - 60 * MIN, eighths: 6 }, { lat: 51.48, lon: -0.45, at: NOW - 60 * MIN, eighths: 8 }]);
    const later = withEarlier(looked([{ lat: 25.25, lon: 55.33, at: NOW + 100 * MIN, eighths: 0 }], NOW + 120 * MIN), first);
    expect(later.looks).toEqual([2525, 5533, 20, 0, 5148, -45, 180, 8]);
    expect(later.looksReadTo).toBe(NOW + 120 * MIN);
    expect(withEarlier(looked([], NOW + 190 * MIN), later).looks).toEqual([2525, 5533, 90, 0]);
    // A run that couldn't read the stream goes on from where the last one stopped.
    expect(withEarlier(world([]), first).looksReadTo).toBe(NOW);
  });

  test("a file written before people's looks were kept is still a good one", () => {
    const old = world([report(25.25, 55.36)]);
    delete old.looks;
    delete old.looksReadTo;
    expect(isWorld(old)).toBe(true);
    expect(nearestLook(old, DUBAI, 75, NOW)).toBeNull();
    expect(withEarlier(looked([]), old).looks).toEqual([]);
    expect(isWorld({ ...old, looks: [1, 2, 3] })).toBe(false);
  });

  test("distances hold across the date line", () => {
    expect(distanceKm({ lat: 0, lon: 179.5 }, { lat: 0, lon: -179.5 })).toBeCloseTo(111.2, 0);
    expect(distanceKm({ lat: 25.25, lon: 55.36 }, { lat: 24.43, lon: 54.65 })).toBeCloseTo(116, 0);
  });

  test("lightning belongs to its square, for 45 minutes", () => {
    const place = { lat: 9.1, lon: 7.4 };
    const file = world([], [placeCell(place) * 4 + 3, placeCell({ lat: 0, lon: 0 }) * 4 + 1]);
    expect(lightningAt(file, place, NOW)).toBe(3);
    expect(lightningAt(file, { lat: 0.1, lon: -0.2 }, NOW)).toBe(1);
    expect(lightningAt(file, { lat: 20, lon: 20 }, NOW)).toBe(0);
    expect(lightningAt(file, place, NOW + 46 * MIN)).toBe(0);
  });

  test("lightning makes a storm of the weather, with its rain or without", () => {
    const calm: Weather = { kind: "sky", cloud: 0.2, wind: 4, windFrom: 300, flashes: 0 };
    expect(withLightning(calm, 0)).toEqual(calm);
    expect(withLightning(calm, 2)).toEqual({ ...calm, kind: "drystorm", cloud: 0.6, flashes: 2 });
    expect(withLightning({ ...calm, kind: "downpour", cloud: 1 }, 1)).toEqual({ ...calm, kind: "storm", cloud: 1, flashes: 1 });
    expect(withLightning({ ...calm, kind: "storm", flashes: 2 }, 1)).toEqual({ ...calm, kind: "storm", flashes: 2 });
  });

  test("a broken or foreign file is no weather", () => {
    expect(isWorld(world([report(1, 1)]))).toBe(true);
    for (const other of [null, "x", [], {}, { ...world([]), reports: [1, 2] }, { ...world([]), pace: "30" }, { ...world([]), lightning: null }]) expect(isWorld(other)).toBe(false);
  });
});
