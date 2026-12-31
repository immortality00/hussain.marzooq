import { settleLimited } from "@/lib/settle-limited";
import { SKY_AGENT } from "@/lib/sky/forecast";
import { LOOK_LASTS_MS, type Look } from "@/lib/sky/world";
import stations from "./stations.json";

// What people at weather stations see when they look up, all over the world, every three hours: how many eighths of the
// sky are covered, high clouds too (SYNOP reports, 2,500 stations in 139 countries on 2026-12-31). From the US National
// Weather Service's public stream: a new file every 5 minutes, public domain, no key. `stations.json` is where they are,
// from the same service (https://tgftp.nws.noaa.gov/data/nsd_bbsss.txt): number, latitude × 100, longitude × 100, …

const STREAM = "https://tgftp.nws.noaa.gov/SL.us008001/DF.an/DC.sflnd/DS.synop";
/** For all of a run's files together: what doesn't come in time is asked for again by the next one. */
const DEADLINE_MS = 20_000;
const MIN = 60_000;
/** A file goes on growing for a few minutes after its first report. */
const AGAIN_MS = 10 * MIN;
const FILES_AT_ONCE = 6;
/** Four hours of them, for the first run or after a long silence. */
const MOST_FILES = 50;

const PLACES = new Map(Array.from({ length: stations.length / 3 }, (_, i) => [stations[i * 3]!, { lat: stations[i * 3 + 1]! / 100, lon: stations[i * 3 + 2]! / 100 }]));
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export type StreamFile = { name: string; at: number };

/** The stream's files, oldest first, from its own list ("… 9991 Dec 31 19:25 sn.0078.txt"), which leaves the year out. */
export function streamFiles(list: string, now: number): StreamFile[] {
  const year = new Date(now).getUTCFullYear();
  return [...list.matchAll(/([A-Z][a-z]{2})\s+(\d{1,2})\s+(\d\d):(\d\d)\s+(sn\.\d{4}\.txt)\s*$/gm)]
    .map(([, month, day, hour, minute, name]) => {
      const at = Date.UTC(year, MONTHS.indexOf(month!), Number(day), Number(hour), Number(minute));
      return { name: name!, at: at > now + 24 * 60 * MIN ? Date.UTC(year - 1, MONTHS.indexOf(month!), Number(day), Number(hour), Number(minute)) : at };
    })
    .sort((a, b) => a.at - b.at);
}

/** When a report was made: it says the day of the month and the hour. */
function madeAt(day: number, hour: number, now: number): number {
  const today = new Date(now);
  const at = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), day, hour);
  return at > now + 60 * MIN ? Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, day, hour) : at;
}

type Said = Look & { named: boolean };

/** One bulletin's reports by people. A machine counts clouds without naming their kinds, and doesn't see the high ones:
 * where one does so, a "clear sky" of its neighbours in the same bulletin isn't believed either. */
function readBulletin(bulletin: string, now: number): Look[] {
  let at: number | null = null;
  const said: Said[] = [];
  for (const piece of bulletin.split("=")) {
    const head = /AAXX\s+(\d\d)(\d\d)[\d/]\s/.exec(piece);
    if (head) at = madeAt(Number(head[1]), Number(head[2]), now);
    const groups = (head ? piece.slice(head.index + head[0].length) : piece).trim().split(/\s+/);
    const [station = "", how = "", sky = ""] = groups;
    const place = /^\d{5}$/.test(station) ? PLACES.get(Number(station)) : undefined;
    // The second group's second number says whether a person is there (1 to 3) or a machine; the third begins with the eighths.
    if (at === null || !place || !/^[0-4/][1-3]/.test(how) || !/^\d[\d/]{4}$/.test(sky)) continue;
    const later = groups.indexOf("333");
    const named = groups.slice(3, later < 0 ? undefined : later).some((group) => /^8[\d/]{4}$/.test(group));
    // 9: the sky can't be seen, for fog or snow.
    said.push({ ...place, at, eighths: Math.min(8, Number(sky[0])), named });
  }
  const machine = said.some(({ eighths, named }) => eighths > 0 && !named);
  return said.filter(({ eighths, named }) => named || (eighths === 0 && !machine)).map(({ lat, lon, at: when, eighths }) => ({ lat, lon, at: when, eighths }));
}

/** A file's reports of the last hours. */
export const readLooks = (file: string, now: number): Look[] =>
  file.split(/####\d+####/).flatMap((bulletin) => readBulletin(bulletin, now)).filter(({ at }) => now - at <= LOOK_LASTS_MS && at <= now + 60 * MIN);

async function readText(name: string, deadline: AbortSignal): Promise<string> {
  const response = await fetch(`${STREAM}/${name}`, { headers: { "user-agent": SKY_AGENT }, cache: "no-store", signal: deadline });
  if (!response.ok) throw new Error(`the weather stations' service answered ${response.status}`);
  return response.text();
}

/** What arrived since the stream was last read (`since`), and up to when it has been read now. */
export async function readObservers(since: number, now: number): Promise<{ looks: Look[]; readTo: number }> {
  const deadline = AbortSignal.timeout(DEADLINE_MS);
  const files = streamFiles(await readText("ls-lt", deadline), now);
  if (!files.length) throw new Error("the weather stations' service has another list");
  const from = Math.max(since - AGAIN_MS, now - LOOK_LASTS_MS);
  const wanted = files.filter(({ at }) => at >= from).slice(-MOST_FILES);
  const answers = await settleLimited(wanted, FILES_AT_ONCE, async ({ name }) => readLooks(await readText(name, deadline), now));
  const looks = answers.flatMap((answer) => (answer.status === "fulfilled" ? answer.value : []));
  const missed = wanted.find((_, index) => answers[index]!.status === "rejected");
  return { looks, readTo: (missed ?? files.at(-1)!).at };
}
