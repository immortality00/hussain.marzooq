import { getStore } from "@netlify/blobs";
import { isWorld, packWorld, SKY_STORE, WORLD_KEY, type World } from "@/lib/sky/world";
import { readAirports } from "./airports";
import { readLightning } from "./lightning";

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export type WorldRun = {
  /** Why the airports' reports couldn't be read; null when they were. */
  failed: string | null;
  /** When the reports the site holds now were read; null when it holds none. */
  readAt: number | null;
};

/**
 * Writes the world's weather for everyone (Netlify Blobs, one file, about 130 KB). Lightning that can't be read is left
 * out until the next run. When the airports can't be read the last file stays, with the pace of now: its reports are
 * used until they are two hours old.
 */
export async function writeWorld(pace: number, now: number): Promise<WorldRun> {
  const store = getStore(SKY_STORE);
  const [airports, lightning] = await Promise.allSettled([readAirports(now), readLightning(now)]);
  if (lightning.status === "rejected") console.error("[sky] no lightning this time:", message(lightning.reason));
  if (airports.status === "fulfilled") {
    const seen = lightning.status === "fulfilled";
    await store.setJSON(WORLD_KEY, packWorld({ at: now, pace, reports: airports.value, lightning: seen ? lightning.value : [], lightningAt: seen ? now : 0 }));
    return { failed: null, readAt: now };
  }

  const failed = message(airports.reason);
  console.error("[sky] the airports' reports can't be read:", failed);
  const last: unknown = await store.get(WORLD_KEY, { type: "json" });
  if (!isWorld(last)) return { failed, readAt: null };
  const world: World = lightning.status === "fulfilled" ? { ...last, pace, lightning: lightning.value, lightningAt: now } : { ...last, pace };
  await store.setJSON(WORLD_KEY, world);
  return { failed, readAt: last.at };
}
