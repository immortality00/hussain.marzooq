// The world's weather in one small file: every airport's latest report and where lightning is. The watch writes it every
// 10 minutes for everyone (lib/server/sky/world.ts); the edge function reads it. Relative imports with extensions (Deno).

import { KINDS, placeCell, type Place, type Weather } from "./message.ts";

export const SKY_STORE = "sky";
export const WORLD_KEY = "world.json";

export type Report = Place & Weather & { at: number };

export type World = {
  /** When it was written, in milliseconds. */
  at: number;
  /** Minutes between two questions of one copy; longer when many copies are open (lib/sky/pace.ts). */
  pace: number;
  /** Eight numbers a report: latitude and longitude × 100, minutes before `at`, kind, cloud × 10, wind, wind from,
   * lightning — see REPORT_SIZE. */
  reports: number[];
  /** The squares with lightning: cell × 4 + how much (1 to 3). */
  lightning: number[];
  lightningAt: number;
};

const REPORT_SIZE = 8;
const REPORT_LASTS_MS = 120 * 60_000;
const LIGHTNING_LASTS_MS = 45 * 60_000;

export function packWorld({ at, pace, reports, lightning, lightningAt }: Omit<World, "reports"> & { reports: Report[] }): World {
  return {
    at,
    pace,
    reports: reports.flatMap((report) => [
      Math.round(report.lat * 100),
      Math.round(report.lon * 100),
      Math.round((at - report.at) / 60_000),
      KINDS.indexOf(report.kind),
      Math.round(report.cloud * 10),
      Math.round(report.wind),
      Math.round(report.windFrom),
      report.flashes,
    ]),
    lightning,
    lightningAt,
  };
}

/** The new file with the reports only the last one holds, until they are two hours old: the airports' service now and
 * then leaves out airports for a few minutes, a whole country's at once. */
export function withEarlier(world: World, last: World | null): World {
  if (!last) return world;
  const later = Math.round((world.at - last.at) / 60_000);
  const byAirport = new Map<string, number[]>();
  for (const [reports, minutes] of [[last.reports, later], [world.reports, 0]] as const) {
    for (let i = 0; i < reports.length; i += REPORT_SIZE) {
      const report = reports.slice(i, i + REPORT_SIZE);
      report[2]! += minutes;
      const airport = `${report[0]},${report[1]}`;
      const known = byAirport.get(airport);
      if (report[2]! * 60_000 <= REPORT_LASTS_MS && !(known && known[2]! < report[2]!)) byAirport.set(airport, report);
    }
  }
  return { ...world, reports: [...byAirport.values()].flat() };
}

const RAD = Math.PI / 180;

/** Kilometres between two places, near enough for a few hundred of them, across the date line too. */
export function distanceKm(a: Place, b: Place): number {
  const turn = ((b.lon - a.lon + 540) % 360) - 180;
  return 6371 * RAD * Math.hypot(turn * Math.cos(((a.lat + b.lat) / 2) * RAD), b.lat - a.lat);
}

/** The nearest airport's report within `withinKm`, unless it is over two hours old. */
export function nearestReport(world: World, place: Place, withinKm: number, now: number): Weather | null {
  const { reports } = world;
  let best = -1;
  let nearest = withinKm;
  for (let i = 0; i < reports.length; i += REPORT_SIZE) {
    if (now - world.at + reports[i + 2]! * 60_000 > REPORT_LASTS_MS) continue;
    const away = distanceKm(place, { lat: reports[i]! / 100, lon: reports[i + 1]! / 100 });
    if (away > nearest) continue;
    nearest = away;
    best = i;
  }
  if (best < 0) return null;
  return {
    kind: KINDS[reports[best + 3]!] ?? "sky",
    cloud: reports[best + 4]! / 10,
    wind: reports[best + 5]!,
    windFrom: reports[best + 6]!,
    flashes: reports[best + 7]!,
  };
}

/** How much lightning a satellite saw round the place in the last minutes: 0 to 3. */
export function lightningAt(world: World, place: Place, now: number): number {
  if (now - world.lightningAt > LIGHTNING_LASTS_MS) return 0;
  const cell = placeCell(place);
  const found = world.lightning.find((entry) => Math.floor(entry / 4) === cell);
  return found === undefined ? 0 : found % 4;
}

const RAINS: readonly Weather["kind"][] = ["rain", "downpour", "drizzle", "sleet"];

/** Lightning over a place makes its weather a storm: with its rain, or a dry one. */
export function withLightning(weather: Weather, flashes: number): Weather {
  const most = Math.max(weather.flashes, flashes);
  if (!flashes || weather.kind === "storm" || weather.kind === "drystorm") return { ...weather, flashes: most };
  const kind = RAINS.includes(weather.kind) ? "storm" : "drystorm";
  return { ...weather, kind, cloud: Math.max(weather.cloud, 0.6), flashes: most };
}

/** Whether a stored file is one of these: an old or a broken one is no weather. */
export function isWorld(value: unknown): value is World {
  if (!value || typeof value !== "object") return false;
  const { at, pace, reports, lightning, lightningAt: seen } = value as Partial<World>;
  return (
    [at, pace, seen].every((number) => typeof number === "number" && Number.isFinite(number)) &&
    Array.isArray(reports) &&
    reports.length % REPORT_SIZE === 0 &&
    Array.isArray(lightning)
  );
}
