import { getStore } from "@netlify/blobs";
import type { Db } from "mongodb";
import { settleLimited } from "@/lib/settle-limited";
import { SKY_ARTWORKS } from "@/lib/sky/artworks";
import { SKY_AGENT } from "@/lib/sky/forecast";
import { readSkyPicture, SKY_ADDRESS } from "@/lib/sky/message";
import { ASKS_PREFIX, choosePace, hourKey, hourOfMark, USUAL_PACE, type PaceState } from "@/lib/sky/pace";
import { SKY_STORE } from "@/lib/sky/world";
import { writeWorld } from "@/lib/server/sky/world";
import type { Finding, SourceResult } from "@/lib/watch-findings";
import { watchStates } from "./state";

// Every 10 minutes, for the artworks that show their viewer's sky ("Celestial Dance", "Happy New Year"): writes the
// world's weather for every copy, counts how often they ask and slows them when there are too many, and asks their
// address itself. Each minted copy depends on that address for good; without it everything in them works but the
// weather, which is a calm sky.

const TIMEOUT_MS = 15_000;
/** The site's reports are used until they are two hours old; this says so a little before. */
const OLD_AFTER_MS = 90 * 60_000;
/** The address may be this far behind the file just written: it keeps what it read for 4 minutes. */
const BEHIND_MINUTES = 40;
const HOURS_KEPT = 35 * 24;
const MOST_MARKS = 1_000;
const DELETES_AT_ONCE = 10;

type SkyWatchDoc = PaceState & { _id: "sky" };

/** What is wrong with the weather, as he is told it; `detail`: what the check saw. */
type Trouble = Omit<Finding, "key">;

/** Nobody can ask for it: a copy opened now has a calm sky, one already open keeps its last weather for about three hours. */
const lost = (detail: string): Trouble => ({
  title: "Two artworks have lost their weather",
  text: `${SKY_ARTWORKS} show a calm sky until it's back. Everything else in them still works.`,
  detail,
  solved: { title: "Two artworks have their weather again", text: `${SKY_ARTWORKS} show everyone their own sky.` },
});

/** Only the airports' reports are missing: the forecast stands in for them (lib/sky/answer.ts). */
const forecastOnly = (detail: string): Trouble => ({
  title: "The airports' weather reports are missing",
  text: `Until they're back, ${SKY_ARTWORKS} show the weather forecast, so their sky can differ from the real one.`,
  detail,
  solved: { title: "The airports' weather reports are back", text: `${SKY_ARTWORKS} show everyone's real sky again.` },
});

/** Moves the marks of the hours that are over into the record: each is deleted first, so none is counted twice. */
export async function countAsks(hours: PaceState["hours"], now: number): Promise<PaceState["hours"]> {
  const store = getStore(SKY_STORE);
  const { blobs } = await store.list({ prefix: ASKS_PREFIX });
  const over = blobs.map(({ key }) => key).filter((key) => hourOfMark(key) < hourKey(now)).slice(0, MOST_MARKS);
  const counted: PaceState["hours"] = { ...hours };
  const removed = await settleLimited(over, DELETES_AT_ONCE, (key) => store.delete(key));
  over.forEach((key, index) => {
    if (removed[index]?.status === "fulfilled") counted[hourOfMark(key)] = (counted[hourOfMark(key)] ?? 0) + 1;
  });
  const oldest = hourKey(now - HOURS_KEPT * 60 * 60_000);
  return Object.fromEntries(Object.entries(counted).filter(([hour]) => hour >= oldest));
}

/** What is wrong with the answer at the address, or null. `writtenMinutes`: how old the site's own file is, Infinity when
 * it has none. */
async function askAddress(writtenMinutes: number): Promise<Trouble | null> {
  try {
    const response = await fetch(`${SKY_ADDRESS}?z=Asia%2FDubai&o=240&n=9`, { headers: { "user-agent": SKY_AGENT }, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) return lost(`${SKY_ADDRESS} answered ${response.status}.`);
    if (!(response.headers.get("content-type") ?? "").startsWith("image/svg+xml")) return lost(`${SKY_ADDRESS} didn't answer with a picture.`);
    if (!readSkyPicture(await response.text())) return lost(`${SKY_ADDRESS} answered with a picture they can't read.`);
    const minutes = response.headers.get("x-sky-file-minutes");
    if (minutes === null || writtenMinutes === Infinity || Number(minutes) <= writtenMinutes + BEHIND_MINUTES) return null;
    return forecastOnly(`${SKY_ADDRESS} doesn't see the airports' reports the site has (${minutes === "none" ? "it finds none" : `its copy is ${minutes} minutes old`}).`);
  } catch (error) {
    return lost(`${SKY_ADDRESS} didn't answer: ${error instanceof Error ? error.message : String(error)}.`);
  }
}

const everyMinutes = (minutes: number) => (minutes < 60 ? `${minutes} minutes` : minutes === 60 ? "hour" : minutes === 1440 ? "day" : `${minutes / 60} hours`);

export async function checkSky(db: Db, now: Date): Promise<SourceResult> {
  const time = now.getTime();
  const records = watchStates<SkyWatchDoc>(db);
  const before = await records.findOne({ _id: "sky" });
  const hours = await countAsks(before?.hours ?? {}, time);
  const last = { hours, pace: before?.pace ?? USUAL_PACE, paceSince: before?.paceSince ?? 0 };
  const pace = choosePace(last, time);
  await records.updateOne({ _id: "sky" }, { $set: { hours, pace, paceSince: pace === last.pace ? last.paceSince : time } }, { upsert: true });

  const { failed, readAt } = await writeWorld(pace, time);
  const old = readAt === null || time - readAt > OLD_AFTER_MS;
  const trouble =
    (await askAddress(readAt === null ? Infinity : (time - readAt) / 60_000)) ??
    (old ? forecastOnly(`The airports' weather service doesn't answer: ${failed}. The site keeps trying.`) : null);

  // One key for both: when one trouble turns into the other, nobody is told that the first is over.
  const findings: Finding[] = trouble ? [{ key: "sky:weather", ...trouble }] : [];
  if (pace > USUAL_PACE) {
    findings.push({
      key: "sky:pace",
      title: "Two artworks look at the sky less often",
      text: `So many copies of ${SKY_ARTWORKS} are open that they would pass Netlify's free limit this month. Each one now looks at its sky every ${everyMinutes(pace)}, not every ${everyMinutes(USUAL_PACE)}. You don't have to do anything.`,
      solved: { title: "Two artworks are back to their usual pace", text: `Every open copy looks at its sky every ${everyMinutes(USUAL_PACE)} again.` },
    });
  }
  return { ok: true, findings };
}
