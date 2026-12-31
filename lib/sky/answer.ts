// What one question gets: the viewer's place, its weather, and when to ask again. Pure but for the two reads it is
// given, so the edge function (netlify/edge-functions/sky.ts) stays a few lines. Relative imports with extensions (Deno).

import type { Hour } from "./forecast.ts";
import type { Place, Sky, Weather } from "./message.ts";
import { USUAL_PACE } from "./pace.ts";
import { lightningAt, nearestLook, nearestReport, withLightning, type World } from "./world.ts";
import { placeOfZone } from "./zones.ts";

export type Question = {
  /** Where the visitor's connection is, as Netlify works it out. */
  geo: { latitude?: unknown; longitude?: unknown } | undefined;
  zone: string | null;
  /** Minutes east of UTC. */
  offset: string | null;
  /** Which question of this sitting it is: 1, 2, 3… */
  count: string | null;
  /** "z": the device says it isn't where its connection is (a private network), so its time zone counts first. */
  whose?: string | null;
};

export type SkySources = {
  world: () => Promise<World | null>;
  forecast: (place: Place) => Promise<Hour | null>;
};

export type SkyAnswer = {
  sky: Sky;
  /** Whether the place's weather is known; without it she dances under a calm sky and asks again soon. */
  known: boolean;
  /** "clock": the device's clock alone says where it is, so its weather isn't looked for. */
  from: "airport" | "forecast" | "far airport" | "clock" | "nothing";
  /** How much of the sky a person at a weather station near there last saw covered, 0 to 1; null when nobody looked. */
  look: number | null;
};

const NEAR_KM = 75;
const FAR_KM = 250;
const FIRST_HOUR = 4;
const CALM: Weather = { kind: "sky", cloud: 0.15, wind: 3, windFrom: 300, flashes: 0 };

const isWithin = (value: unknown, most: number): value is number => typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= most;

/** Where the viewer is: by the connection, else by the device's time zone (the other way round when `whose` is "z").
 * `sure` is false for a guess from the clock alone, whose weather would be someone else's. */
export function placeOf({ geo, zone, offset, whose }: Omit<Question, "count">): Place & { sure: boolean } {
  const named = placeOfZone(zone);
  if (whose === "z" && named) return { ...named, sure: true };
  const lat = Number(geo?.latitude ?? NaN);
  const lon = Number(geo?.longitude ?? NaN);
  if (isWithin(lat, 90) && isWithin(lon, 180) && (lat !== 0 || lon !== 0)) return { lat, lon, sure: true };
  if (named) return { ...named, sure: true };
  const minutes = /^-?\d{1,3}$/.test(offset ?? "") ? Number(offset) : 0;
  return { lat: 30, lon: Math.max(-180, Math.min(180, minutes / 4)), sure: false };
}

/** Minutes until the next question: often in the first hour, then at the site's pace; soon when there was no weather. */
export function nextQuestion(count: number, pace: number, known: boolean): number {
  if (pace > USUAL_PACE) return pace;
  if (!known) return count <= 3 ? 5 : 15;
  return count <= FIRST_HOUR ? 15 : pace;
}

type Found = { weather: Weather | null; from: SkyAnswer["from"]; look: number | null };

/** An airport reports only the clouds that matter to a plane: "CAVOK" is said under a sky full of high ones. What is above
 * comes from the forecast; what it says of low clouds, rain and wind stays the airport's. */
const withCloudsAbove = (weather: Weather, hour: Hour | null): Weather => (hour ? { ...weather, cloud: Math.max(weather.cloud, hour.above) } : weather);

/** How much a person's own look at the sky counts beside what airport and forecast make of it. Measured on 2026-12-31 with
 * 415 people's reports of the same evening: without it the answer was off by 17 % of the sky, with it (three hours old) by 12 %. */
const LOOK_SHARE = 0.7;

/** Whose weather it is before anybody has looked up: the near airport's, else the forecast's, else a far airport's. */
function reportedAt(place: Place, world: World | null, hour: Hour | null, now: number): Omit<Found, "look"> & { least: number } {
  const near = world && nearestReport(world, place, NEAR_KM, now);
  if (near) return { weather: withCloudsAbove(near, hour), from: "airport", least: near.cloud };
  if (hour) return { weather: hour.weather, from: "forecast", least: 0 };
  const far = world && nearestReport(world, place, FAR_KM, now);
  return { weather: far, from: far ? "far airport" : "nothing", least: 0 };
}

async function weatherAt(place: Place, world: World | null, sources: SkySources, now: number): Promise<Found> {
  const { weather, from, least } = reportedAt(place, world, await sources.forecast(place), now);
  if (!weather || !world) return { weather, from, look: null };
  const look = nearestLook(world, place, NEAR_KM, now);
  // Clouds the airport sees now are there, whatever somebody saw hours ago.
  const cloud = look === null ? weather.cloud : Math.max(least, look * LOOK_SHARE + weather.cloud * (1 - LOOK_SHARE));
  return { weather: withLightning({ ...weather, cloud }, lightningAt(world, place, now)), from, look };
}

export async function answerSky(question: Question, sources: SkySources, now: number): Promise<SkyAnswer> {
  const { sure, lat, lon } = placeOf(question);
  const count = /^\d{1,6}$/.test(question.count ?? "") ? Math.max(1, Number(question.count)) : 1;
  const world = await sources.world();
  const { weather, from, look }: Found = sure ? await weatherAt({ lat, lon }, world, sources, now) : { weather: null, from: "clock", look: null };
  const known = weather !== null || !sure;
  return { sky: { lat, lon, ...(weather ?? CALM), next: nextQuestion(count, world?.pace ?? USUAL_PACE, known) }, known, from, look };
}
