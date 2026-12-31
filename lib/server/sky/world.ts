import { getStore } from "@netlify/blobs";
import { isWorld, packWorld, SKY_STORE, withEarlier, WORLD_KEY, type World } from "@/lib/sky/world";
import { readAirports } from "./airports";
import { readLightning } from "./lightning";
import { readObservers } from "./observers";

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export type WorldRun = {
  /** Why the airports' reports couldn't be read; null when they were. */
  failed: string | null;
  /** When the reports the site holds now were read; null when it holds none. */
  readAt: number | null;
};

/**
 * Writes the world's weather for everyone (Netlify Blobs, one file, about 170 KB). Lightning that can't be read is left
 * out until the next run. A place the new reports miss keeps its last one, and when no airport can be read the last file
 * stays, with the pace of now: an airport's report is used until it is two hours old, a person's look for four.
 */
export async function writeWorld(pace: number, now: number): Promise<WorldRun> {
  const store = getStore(SKY_STORE);
  const [file] = await Promise.allSettled([store.get(WORLD_KEY, { type: "json" })]);
  const last: World | null = file.status === "fulfilled" && isWorld(file.value) ? file.value : null;
  const [airports, lightning, people] = await Promise.allSettled([readAirports(now), readLightning(now), readObservers(last?.looksReadTo ?? 0, now)]);
  if (lightning.status === "rejected") console.error("[sky] no lightning this time:", message(lightning.reason));
  if (people.status === "rejected") console.error("[sky] nobody's look at the sky this time:", message(people.reason));
  if (airports.status === "fulfilled") {
    const world = packWorld({
      at: now,
      pace,
      reports: airports.value,
      ...(people.status === "fulfilled" ? { looks: people.value.looks, looksReadTo: people.value.readTo } : {}),
      ...(lightning.status === "fulfilled" ? { lightning: lightning.value, lightningAt: now } : { lightning: [], lightningAt: 0 }),
    });
    await store.setJSON(WORLD_KEY, withEarlier(world, last));
    return { failed: null, readAt: now };
  }

  const failed = message(airports.reason);
  console.error("[sky] the airports' reports can't be read:", failed);
  if (file.status === "rejected") throw file.reason;
  if (!last) return { failed, readAt: null };
  const world: World = lightning.status === "fulfilled" ? { ...last, pace, lightning: lightning.value, lightningAt: now } : { ...last, pace };
  await store.setJSON(WORLD_KEY, world);
  return { failed, readAt: last.at };
}
