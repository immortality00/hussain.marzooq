import { gunzipSync } from "node:zlib";
import { SKY_AGENT } from "@/lib/sky/forecast";
import type { SkyKind } from "@/lib/sky/message";
import type { Report } from "@/lib/sky/world";

// Every airport's latest weather report (METAR), one file for the whole world from the US National Weather Service's
// Aviation Weather Center: public domain, no key. https://aviationweather.gov/data/api/ asks for the file instead of
// many questions.

const FILE = "https://aviationweather.gov/data/cache/metars.cache.csv.gz";
const TIMEOUT_MS = 15_000;
const LASTS_MS = 120 * 60_000;
/** A normal day has about 5,000. */
const FEWEST = 500;
const KNOT = 0.514444;

/** A line of a CSV file; the report itself may hold commas inside quotes. */
export function csvCells(line: string): string[] {
  const cells: string[] = [];
  let cell = "";
  let quoted = false;
  for (const char of line) {
    if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) {
      cells.push(cell);
      cell = "";
    } else cell += char;
  }
  return [...cells, cell];
}

const COVER: Record<string, number> = { FEW: 0.2, SCT: 0.4, BKN: 0.75, OVC: 1, OVX: 1 };
const CLEAR = /\b(?:CLR|SKC|NSC|NCD|CAVOK)\b/;

/** How much of the sky is covered; null when the report doesn't say. */
export function coverOf(layers: string[], raw: string): number | null {
  const covers = layers.flatMap((layer) => COVER[layer] ?? []);
  if (covers.length) return Math.max(...covers);
  return CLEAR.test(raw.split(" RMK ")[0]!) ? 0 : null;
}

/** Rain and thunder come from clouds, also where an automatic station counts none. */
const LEAST_CLOUD: Partial<Record<SkyKind, number>> = { drizzle: 0.8, rain: 0.8, downpour: 0.9, sleet: 0.8, snow: 0.8, blizzard: 0.9, storm: 0.9, drystorm: 0.6 };

const PRECIPITATION = /DZ|RA|SN|SG|PL|GR|GS|UP/;

/** What a report's weather words mean for her: "-SHRA BR", "VCTS", "BLDU". */
export function weatherOf(words: string, { miles, celsius, wind }: { miles: number; celsius: number; wind: number }): { kind: SkyKind; flashes: number } {
  const all = words.split(" ").filter(Boolean);
  // "VC": seen from the airport, not over it. Only thunder counts from there.
  const here = all.filter((word) => !word.startsWith("VC"));
  const has = (pattern: RegExp) => here.some((word) => pattern.test(word));
  const only = (kind: SkyKind) => ({ kind, flashes: 0 });

  if (all.some((word) => word.includes("TS"))) {
    const flashes = has(/^\+.*TS/) ? 3 : has(/TS/) ? 2 : 1;
    return { kind: has(PRECIPITATION) ? "storm" : "drystorm", flashes };
  }
  const fog = has(/^(?:FZ)?FG$/);
  if (has(/PL|GR|GS|^[-+]?FZ(?:RA|DZ)/) || (has(/SN/) && has(/RA|DZ/))) return only("sleet");
  if (has(/^\+(?:SH)?SN|BLSN/) || (has(/SN/) && wind >= 14)) return only("blizzard");
  if (has(/^[-+]?(?:SH)?S[NG]/)) return only("snow");
  if (has(/^\+(?:SH)?RA/)) return only("downpour");
  if (has(/^(?:SH)?RA|^\+DZ/)) return only("rain");
  if (has(/^-(?:SH)?RA/) || (has(/DZ/) && !fog)) return only("drizzle");
  if (has(/UP/)) return only(celsius <= 0 ? "snow" : "drizzle");
  if (has(/SS|DS|BLDU|BLSA|^[-+]?(?:DU|SA)$/)) return only("dust");
  if (fog || (has(/^BR$/) && miles <= 1)) return only("fog");
  if (has(/HZ|FU|VA|DRDU|DRSA/)) return only("haze");
  return only("sky");
}

const amount = (text: string | undefined, otherwise: number) => (text && Number.isFinite(Number(text)) ? Number(text) : otherwise);

/** The file's reports of the last two hours, one an airport; those that say nothing about the sky are left out. */
export function readReports(file: string, now: number): Report[] {
  const lines = file.split("\n");
  const top = lines.findIndex((line) => line.startsWith("raw_text,"));
  if (top < 0) throw new Error("the airports' file has another form");
  const names = csvCells(lines[top]!);
  const column = (name: string) => names.indexOf(name);
  const layers = names.flatMap((name, index) => (name === "sky_cover" ? [index] : []));
  const at = { raw: column("raw_text"), station: column("station_id"), time: column("observation_time"), lat: column("latitude"), lon: column("longitude"), celsius: column("temp_c"), from: column("wind_dir_degrees"), knots: column("wind_speed_kt"), miles: column("visibility_statute_mi"), words: column("wx_string") };
  if (Object.values(at).includes(-1) || !layers.length) throw new Error("the airports' file has other columns");

  const latest = new Map<string, Report>();
  for (const line of lines.slice(top + 1)) {
    if (!line) continue;
    const cells = csvCells(line);
    const time = Date.parse(cells[at.time] ?? "");
    const lat = amount(cells[at.lat], NaN);
    const lon = amount(cells[at.lon], NaN);
    if (!(now - time <= LASTS_MS && time <= now + 10 * 60_000) || !(Math.abs(lat) <= 90 && Math.abs(lon) <= 180) || (lat === 0 && lon === 0)) continue;
    const wind = amount(cells[at.knots], 0) * KNOT;
    const words = cells[at.words] ?? "";
    const cover = coverOf(layers.map((index) => cells[index] ?? ""), cells[at.raw] ?? "");
    const weather = weatherOf(words, { miles: amount(cells[at.miles], 10), celsius: amount(cells[at.celsius], 15), wind });
    if (cover === null && weather.kind === "sky") continue;
    const cloud = Math.max(cover ?? 0.4, LEAST_CLOUD[weather.kind] ?? 0);
    const station = cells[at.station] ?? "";
    const known = latest.get(station);
    if (known && known.at >= time) continue;
    latest.set(station, { lat, lon, at: time, ...weather, cloud, wind, windFrom: amount(cells[at.from], 0) % 360 });
  }
  return [...latest.values()];
}

export async function readAirports(now: number): Promise<Report[]> {
  const response = await fetch(FILE, { headers: { "user-agent": SKY_AGENT }, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`the airports' weather service answered ${response.status}`);
  const reports = readReports(gunzipSync(Buffer.from(await response.arrayBuffer())).toString("utf8"), now);
  if (reports.length < FEWEST) throw new Error(`the airports' file holds only ${reports.length} fresh reports`);
  return reports;
}
