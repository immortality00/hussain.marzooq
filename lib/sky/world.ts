// The world's weather in one small file: every airport's latest report, what people at weather stations see of the sky,
// and where lightning is. The watch writes it every 10 minutes for everyone (lib/server/sky/world.ts); the edge function
// reads it. Relative imports with extensions (Deno).

import { KINDS, placeCell, type Place, type Weather } from "./message.ts";

export const SKY_STORE = "sky";
export const WORLD_KEY = "world.json";

export type Report = Place & Weather & { at: number };

/** What a person at a weather station sees: how many eighths of the whole sky are covered. */
export type Look = Place & { at: number; eighths: number };

export type World = {
  /** When it was written, in milliseconds. */
  at: number;
  /** Minutes between two questions of one copy; longer when many copies are open (lib/sky/pace.ts). */
  pace: number;
  /** Eight numbers a report: latitude and longitude × 100, minutes before `at`, kind, cloud × 10, wind, wind from,
   * lightning — see REPORT_SIZE. */
  reports: number[];
  /** Four numbers a look: latitude and longitude × 100, minutes before `at`, eighths. None in a file from before 2027. */
  looks?: number[];
  /** Up to when the stations' stream has been read. */
  looksReadTo?: number;
  /** The squares with lightning: cell × 4 + how much (1 to 3). */
  lightning: number[];
  lightningAt: number;
};

const REPORT_SIZE = 8;
const REPORT_LASTS_MS = 120 * 60_000;
const LOOK_SIZE = 4;
/** They look every three hours, and what they saw arrives within the next one. */
export const LOOK_LASTS_MS = 240 * 60_000;
const LIGHTNING_LASTS_MS = 45 * 60_000;

type Unpacked = Omit<World, "reports" | "looks"> & { reports: Report[]; looks?: Look[] };

export function packWorld({ at, pace, reports, looks = [], looksReadTo = 0, lightning, lightningAt }: Unpacked): World {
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
    looks: looks.flatMap((look) => [Math.round(look.lat * 100), Math.round(look.lon * 100), Math.round((at - look.at) / 60_000), look.eighths]),
    looksReadTo,
    lightning,
    lightningAt,
  };
}

/** The newest entry of each place, from both lists, while it lasts. An entry starts with its place and its age in minutes. */
function newestOf(earlier: number[], later: number[], size: number, minutesBetween: number, lastsMs: number): number[] {
  const byPlace = new Map<string, number[]>();
  for (const [entries, minutes] of [[earlier, minutesBetween], [later, 0]] as const) {
    for (let i = 0; i < entries.length; i += size) {
      const entry = entries.slice(i, i + size);
      entry[2]! += minutes;
      const place = `${entry[0]},${entry[1]}`;
      const known = byPlace.get(place);
      if (entry[2]! * 60_000 <= lastsMs && !(known && known[2]! < entry[2]!)) byPlace.set(place, entry);
    }
  }
  return [...byPlace.values()].flat();
}

/** The new file with what only the last one holds, until it is too old: the airports' service now and then leaves out
 * airports for a few minutes, a whole country's at once, and people look at the sky only every three hours. */
export function withEarlier(world: World, last: World | null): World {
  const between = last ? Math.round((world.at - last.at) / 60_000) : 0;
  return {
    ...world,
    reports: newestOf(last?.reports ?? [], world.reports, REPORT_SIZE, between, REPORT_LASTS_MS),
    looks: newestOf(last?.looks ?? [], world.looks ?? [], LOOK_SIZE, between, LOOK_LASTS_MS),
    looksReadTo: Math.max(world.looksReadTo ?? 0, last?.looksReadTo ?? 0),
  };
}

const RAD = Math.PI / 180;

/** Kilometres between two places, near enough for a few hundred of them, across the date line too. */
export function distanceKm(a: Place, b: Place): number {
  const turn = ((b.lon - a.lon + 540) % 360) - 180;
  return 6371 * RAD * Math.hypot(turn * Math.cos(((a.lat + b.lat) / 2) * RAD), b.lat - a.lat);
}

/** Where in a list the nearest entry within `withinKm` starts, among those that aren't too old; -1 for none. */
function nearestOf(entries: number[], size: number, place: Place, withinKm: number, minutesSince: number, lastsMs: number): number {
  let best = -1;
  let nearest = withinKm;
  for (let i = 0; i < entries.length; i += size) {
    if ((minutesSince + entries[i + 2]!) * 60_000 > lastsMs) continue;
    const away = distanceKm(place, { lat: entries[i]! / 100, lon: entries[i + 1]! / 100 });
    if (away > nearest) continue;
    nearest = away;
    best = i;
  }
  return best;
}

/** The nearest airport's report within `withinKm`, unless it is over two hours old. */
export function nearestReport({ at, reports }: World, place: Place, withinKm: number, now: number): Weather | null {
  const best = nearestOf(reports, REPORT_SIZE, place, withinKm, (now - at) / 60_000, REPORT_LASTS_MS);
  if (best < 0) return null;
  return {
    kind: KINDS[reports[best + 3]!] ?? "sky",
    cloud: reports[best + 4]! / 10,
    wind: reports[best + 5]!,
    windFrom: reports[best + 6]!,
    flashes: reports[best + 7]!,
  };
}

/** How much of the sky the nearest person within `withinKm` last saw covered, 0 to 1; null when nobody looked lately. */
export function nearestLook({ at, looks = [] }: World, place: Place, withinKm: number, now: number): number | null {
  const best = nearestOf(looks, LOOK_SIZE, place, withinKm, (now - at) / 60_000, LOOK_LASTS_MS);
  return best < 0 ? null : looks[best + 3]! / 8;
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
  const { at, pace, reports, looks = [], lightning, lightningAt: seen } = value as Partial<World>;
  return (
    [at, pace, seen].every((number) => typeof number === "number" && Number.isFinite(number)) &&
    Array.isArray(reports) &&
    reports.length % REPORT_SIZE === 0 &&
    Array.isArray(looks) &&
    looks.length % LOOK_SIZE === 0 &&
    Array.isArray(lightning)
  );
}
