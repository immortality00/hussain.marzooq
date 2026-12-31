// What hussain.art tells an artwork about its viewer's sky: an empty picture whose width and height are the message,
// because a marketplace lets an artwork load pictures and nothing else. The same numbers are read inside the artworks'
// pinned files (decodeSky, the same code in "Happy New Year", minted on 2027-01-01, and "Celestial Dance"), so NOTHING
// here may change: not an order, not a list, not the address. An artwork with another message gets its own address.
// Used by the edge function: no imports, or relative ones with their extension (Deno).

export const SKY_ADDRESS = "https://hussain.art/sky/now.svg";

export const KINDS = ["sky", "fog", "drizzle", "rain", "downpour", "sleet", "snow", "blizzard", "drystorm", "storm", "dust", "haze"] as const;
export type SkyKind = (typeof KINDS)[number];

/** Wind in metres a second. */
const WINDS = [0, 1, 2, 3, 4, 5, 6, 8, 10, 12, 14, 17, 20, 24, 28, 33];
/** Minutes until she asks again. */
export const PACES = [5, 15, 30, 60, 180, 360, 720, 1440] as const;

export type Weather = {
  kind: SkyKind;
  /** 0 clear to 1 overcast. */
  cloud: number;
  wind: number;
  /** Degrees the wind comes from. */
  windFrom: number;
  /** Lightning: 0 none, 1 some, 2 much, 3 a violent storm. */
  flashes: number;
};
export type Place = { lat: number; lon: number };
export type Sky = Weather & Place & { next: number };

const PLACES = 360 * 720;
const SKIES = KINDS.length * 11 * WINDS.length * 8 * PACES.length * 4;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const wrap = (value: number, turn: number) => ((value % turn) + turn) % turn;
const nearestIndex = (list: readonly number[], value: number) =>
  list.reduce((best, item, index) => (Math.abs(item - value) < Math.abs(list[best]! - value) ? index : best), 0);
const checkOf = (place: number, sky: number) => (place * 31 + sky * 17 + 7) % 61;

/** The half-degree square a place falls in, as one number. */
export function placeCell({ lat, lon }: Place): number {
  return clamp(Math.round((lat + 90) * 2), 0, 359) * 720 + wrap(Math.round((lon + 180) * 2), 720);
}

export const cellPlace = (cell: number): Place => ({ lat: Math.floor(cell / 720) / 2 - 90, lon: (cell % 720) / 2 - 180 });

export function encodeSky(sky: Sky): { width: number; height: number } {
  const place = placeCell(sky);
  let code = Math.max(0, KINDS.indexOf(sky.kind));
  code = code * 11 + clamp(Math.round(sky.cloud * 10), 0, 10);
  code = code * WINDS.length + nearestIndex(WINDS, sky.wind);
  code = code * 8 + wrap(Math.round(sky.windFrom / 45), 8);
  code = code * PACES.length + nearestIndex(PACES, sky.next);
  code = code * 4 + clamp(Math.round(sky.flashes), 0, 3);
  const check = checkOf(place, code);
  return { width: 1 + place + check * PLACES, height: 1 + code + (check % 11) * SKIES };
}

/** Null for anything that isn't one of these pictures: an error page, a proxy's own image. */
export function decodeSky(width: number, height: number): Sky | null {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) return null;
  const place = (width - 1) % PLACES;
  const check = Math.floor((width - 1) / PLACES);
  let code = (height - 1) % SKIES;
  if (check > 60 || Math.floor((height - 1) / SKIES) !== check % 11 || checkOf(place, code) !== check) return null;
  const take = (count: number) => {
    const value = code % count;
    code = Math.floor(code / count);
    return value;
  };
  const flashes = take(4);
  const next = PACES[take(PACES.length)]!;
  const windFrom = take(8) * 45;
  const wind = WINDS[take(WINDS.length)]!;
  const cloud = take(11) / 10;
  return { ...cellPlace(place), kind: KINDS[take(KINDS.length)]!, cloud, wind, windFrom, flashes, next };
}

export function skyPicture(sky: Sky): string {
  const { width, height } = encodeSky(sky);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"/>`;
}

/** The message inside a picture as text: what the watch reads back. */
export function readSkyPicture(svg: string): Sky | null {
  const size = /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="(\d{1,8})" height="(\d{1,8})"\/>$/.exec(svg.trim());
  return size ? decodeSky(Number(size[1]), Number(size[2])) : null;
}
