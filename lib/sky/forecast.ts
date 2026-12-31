// MET Norway's forecast for this hour (CC BY 4.0, no key): the whole weather where no airport is near, and everywhere the
// clouds too high for an airport's report. Its terms: say who asks, round the place, and don't ask again for the same
// place within three hours (outside the Nordics) — the hours ahead are kept instead. Relative imports with extensions (Deno).

import type { Place, SkyKind, Weather } from "./message.ts";

/** Who asks, as the weather services want it: the site, and a page that says who runs it. */
export const SKY_AGENT = "hussain.art/sky (https://hussain.art/privacy)";
export const FORECAST_LASTS_MS = 3 * 60 * 60_000;
const HOURS_KEPT = 5;
/** High clouds are thin: the moon shines through them, so a sky full of them isn't a closed one. */
const HIGH_CLOUDS_SHOW = 0.75;

/** `above`: how much middle and high clouds cover, 0 to 1. */
export type Hour = { at: number; weather: Weather; above: number };
export type Forecast = { askedAt: number; hours: Hour[] };

export const forecastAddress = ({ lat, lon }: Place) =>
  `https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=${lat.toFixed(1)}&lon=${lon.toFixed(1)}`;

/** One of MET Norway's symbols ("lightrainshowersandthunder_day") as one of the artworks' weathers. */
export function kindOfSymbol(symbol: string): SkyKind {
  if (symbol.includes("thunder")) return "storm";
  if (symbol.includes("snow")) return symbol.startsWith("heavy") ? "blizzard" : "snow";
  if (symbol.includes("sleet")) return "sleet";
  if (symbol.includes("rain")) return symbol.startsWith("heavy") ? "downpour" : symbol.startsWith("light") ? "drizzle" : "rain";
  return symbol.startsWith("fog") ? "fog" : "sky";
}

type Entry = {
  time?: string;
  data?: {
    instant?: { details?: Partial<Record<"cloud_area_fraction" | "cloud_area_fraction_low" | "cloud_area_fraction_medium" | "cloud_area_fraction_high" | "wind_speed" | "wind_from_direction", number>> };
    next_1_hours?: { summary?: { symbol_code?: string } };
    next_6_hours?: { summary?: { symbol_code?: string } };
  };
};

const numberOf = (value: unknown, otherwise: number) => (typeof value === "number" && Number.isFinite(value) ? value : otherwise);
const share = (percent: unknown, otherwise = 0) => Math.min(1, Math.max(0, numberOf(percent, otherwise) / 100));

/** The next hours of an answer; empty when it isn't one. */
export function readForecast(answer: unknown, now: number): Hour[] {
  const entries = (answer as { properties?: { timeseries?: Entry[] } } | null)?.properties?.timeseries;
  if (!Array.isArray(entries)) return [];
  return entries
    .map(({ time, data }): Hour => {
      const details = data?.instant?.details;
      const symbol = (data?.next_1_hours ?? data?.next_6_hours)?.summary?.symbol_code ?? "";
      const kind = kindOfSymbol(symbol);
      const above = Math.max(share(details?.cloud_area_fraction_medium), share(details?.cloud_area_fraction_high) * HIGH_CLOUDS_SHOW);
      const low = details?.cloud_area_fraction_low;
      return {
        at: Date.parse(time ?? ""),
        above,
        weather: {
          kind,
          cloud: low === undefined ? share(details?.cloud_area_fraction, 15) : Math.max(share(low), above),
          wind: numberOf(details?.wind_speed, 3),
          windFrom: numberOf(details?.wind_from_direction, 300),
          flashes: kind === "storm" ? 1 : 0,
        },
      };
    })
    .filter(({ at }) => Number.isFinite(at) && at > now - 60 * 60_000)
    .slice(0, HOURS_KEPT);
}

/** The hour `now` falls in, from a forecast that is still good. */
export function hourOf(forecast: Forecast | null, now: number): Hour | null {
  if (!forecast || now - forecast.askedAt > FORECAST_LASTS_MS) return null;
  return forecast.hours.findLast(({ at }) => at <= now) ?? forecast.hours[0] ?? null;
}

/** Whether a stored forecast can still be used: one kept before the clouds' heights were read can't. */
export const isFresh = (forecast: Forecast | null, now: number): forecast is Forecast =>
  !!forecast && now - forecast.askedAt <= FORECAST_LASTS_MS && forecast.hours.every(({ above }) => typeof above === "number");
