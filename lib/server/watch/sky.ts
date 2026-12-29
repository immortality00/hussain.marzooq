import { getStore } from "@netlify/blobs";
import type { Db } from "mongodb";
import { settleLimited } from "@/lib/settle-limited";
import { SKY_AGENT } from "@/lib/sky/forecast";
import { readSkyPicture, SKY_ADDRESS } from "@/lib/sky/message";
import { ASKS_PREFIX, choosePace, hourKey, hourOfMark, USUAL_PACE, type PaceState } from "@/lib/sky/pace";
import { SKY_STORE } from "@/lib/sky/world";
import { writeWorld } from "@/lib/server/sky/world";
import type { Finding, SourceResult } from "@/lib/watch-findings";
import { watchStates } from "./state";

// Every 10 minutes, for the artwork "The Dancer of Your Sky": writes the world's weather for every copy of her, counts
// how often they ask and slows them when there are too many, and asks her address itself. Each minted copy depends on
// that address for good; without it she keeps her hour, sun, moon and touch under a calm sky.

const TIMEOUT_MS = 15_000;
/** The site's reports are used until they are two hours old; this says so a little before. */
const OLD_AFTER_MS = 90 * 60_000;
/** Her address may be this far behind the file just written: it keeps what it read for 4 minutes. */
const BEHIND_MINUTES = 40;
const HOURS_KEPT = 35 * 24;
const MOST_MARKS = 1_000;
const DELETES_AT_ONCE = 10;
const HER = "“The Dancer of Your Sky”";

type SkyWatchDoc = PaceState & { _id: "sky" };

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

/** What is wrong with the answer at her address, or null. `writtenMinutes`: how old the site's own file is. */
async function askAddress(writtenMinutes: number): Promise<string | null> {
  try {
    const response = await fetch(`${SKY_ADDRESS}?z=Asia%2FDubai&o=240&n=9`, { headers: { "user-agent": SKY_AGENT }, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) return `${SKY_ADDRESS} answered ${response.status}.`;
    if (!(response.headers.get("content-type") ?? "").startsWith("image/svg+xml")) return `${SKY_ADDRESS} didn't answer with a picture.`;
    if (!readSkyPicture(await response.text())) return `${SKY_ADDRESS} answered with a picture she can't read.`;
    const minutes = response.headers.get("x-sky-file-minutes");
    if (minutes === null || Number(minutes) <= writtenMinutes + BEHIND_MINUTES) return null;
    return `${SKY_ADDRESS} doesn't see the airports' reports the site has (${minutes === "none" ? "it finds none" : `its copy is ${minutes} minutes old`}).`;
  } catch (error) {
    return `${SKY_ADDRESS} didn't answer: ${error instanceof Error ? error.message : String(error)}.`;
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
  const problem = await askAddress(readAt === null ? Infinity : (time - readAt) / 60_000);

  const findings: Finding[] = [];
  const old = readAt === null || time - readAt > OLD_AFTER_MS;
  if (problem || old) {
    findings.push({
      key: "sky:weather",
      title: `${HER} has lost her weather`,
      text: "Everyone sees her under a calm sky. Her hour, sun, moon and touch still work.",
      detail: problem ?? `The airports' weather service doesn't answer: ${failed}. The site keeps trying.`,
      solved: { title: `${HER} has her weather again`, text: "Everyone sees her under their own sky." },
    });
  }
  if (pace > USUAL_PACE) {
    findings.push({
      key: "sky:pace",
      title: `${HER} looks at the sky less often`,
      text: `So many copies are open that they would pass Netlify's free limit this month. Each one now looks at its sky every ${everyMinutes(pace)}, not every ${everyMinutes(USUAL_PACE)}. You don't have to do anything.`,
      solved: { title: `${HER} is back to her usual pace`, text: `Each copy looks at its sky every ${everyMinutes(USUAL_PACE)} again.` },
    });
  }
  return { ok: true, findings };
}
