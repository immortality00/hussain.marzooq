import type { Db } from "mongodb";
import { revalidateMediaSurfaces, revalidatePublicTree } from "@/app/api/_lib/revalidate";
import { syncNftChainIfDue } from "@/lib/server/nft-sync";
import { retryMissingPostersIfDue } from "@/lib/server/video-poster-retry";
import { watchStates } from "./state";

/**
 * The site's own upkeep, on every run of the watch (2 minutes). Public pages are cached for a day and refreshed by the
 * saves that change them; what changes by the clock alone is refreshed here: a scheduled photo, film or post going
 * live, an NFT sale starting or ending. The thumbnail retry and the NFT chain sync run here too — they used to run
 * inside page builds, which can't refresh pages and failed the cached rebuild.
 */
export async function runSiteUpkeep(db: Db, now: Date): Promise<void> {
  const results = await Promise.allSettled([refreshTimedPages(db, now), retryMissingPostersIfDue(), syncNftChainIfDue()]);
  for (const result of results) {
    if (result.status === "rejected") console.error("[watch] site upkeep failed:", result.reason);
  }
}

type PagesWatchDoc = { _id: "pages"; checkedAt: Date };

// The first run (no record yet) looks this far back; a deploy has just refreshed every page anyway.
const FIRST_WINDOW_MS = 10 * 60_000;

export type TimedChanges = { media: boolean; blog: boolean; nft: boolean };

const timeOf = (value: unknown) =>
  value instanceof Date ? value.getTime() : typeof value === "string" ? Date.parse(value) : Number.NaN;

/** Whether any of `times` (Dates or ISO strings) falls after `since` and at or before `now`. */
export function crossedBetween(times: unknown[], since: number, now: number): boolean {
  return times.some((value) => {
    const at = timeOf(value);
    return Number.isFinite(at) && at > since && at <= now;
  });
}

type NftTimes = {
  nft?: { openUntil?: unknown; chain?: { facts?: { edition?: { mintEnd?: unknown }; sale?: { start?: unknown; end?: unknown } } } };
};

/** What changed with the clock in (since, now]: scheduled media going live, scheduled posts, NFT sales starting or ending. */
export async function findTimedChanges(db: Db, since: Date, now: Date): Promise<TimedChanges> {
  const window = { $gt: since, $lte: now };
  const [media, blog, nfts] = await Promise.all([
    db.collection("media").findOne({ publishAt: window }, { projection: { _id: 1 } }),
    db.collection("blog_posts").findOne({ isPublished: true, publishedAt: window }, { projection: { _id: 1 } }),
    db
      .collection<NftTimes>("media")
      .find(
        { $or: [{ "nft.chain.facts": { $exists: true } }, { "nft.openUntil": { $type: "string" } }] },
        {
          projection: {
            "nft.openUntil": 1,
            "nft.chain.facts.edition.mintEnd": 1,
            "nft.chain.facts.sale.start": 1,
            "nft.chain.facts.sale.end": 1,
          },
        },
      )
      .toArray(),
  ]);
  const times = nfts.flatMap(({ nft }) => [
    nft?.openUntil,
    nft?.chain?.facts?.edition?.mintEnd,
    nft?.chain?.facts?.sale?.start,
    nft?.chain?.facts?.sale?.end,
  ]);
  return { media: media !== null, blog: blog !== null, nft: crossedBetween(times, since.getTime(), now.getTime()) };
}

/** Refreshes the pages whose content changed with the clock since the last run, then records this run. */
export async function refreshTimedPages(db: Db, now: Date): Promise<TimedChanges> {
  const states = watchStates<PagesWatchDoc>(db);
  const record = await states.findOne({ _id: "pages" });
  const last = record?.checkedAt instanceof Date ? record.checkedAt : new Date(now.getTime() - FIRST_WINDOW_MS);
  if (last.getTime() >= now.getTime()) return { media: false, blog: false, nft: false };

  const changes = await findTimedChanges(db, last, now);
  // Media going live also joins the transition photos; every page shows media, so all of them refresh.
  if (changes.media) revalidateMediaSurfaces();
  else if (changes.nft) revalidatePublicTree("/nft");
  if (changes.blog) revalidatePublicTree("/blog");
  if (changes.media || changes.blog || changes.nft) {
    const what = Object.entries(changes).filter(([, changed]) => changed).map(([kind]) => kind).join(", ");
    console.info(`[watch] pages refreshed for scheduled ${what}`);
  }

  await states.updateOne({ _id: "pages" }, { $set: { checkedAt: now } }, { upsert: true });
  return changes;
}
