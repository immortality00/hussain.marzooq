import { after } from "next/server";
import type { Db } from "mongodb";
import { getDb } from "./db";
import { mintingOpen } from "./nft-collection";
import { isBuildPhase } from "./public-read";
import { findRegistration } from "./nft-chain";
import { confirmDraft } from "./nft-draft-chain";
import { removeDraftFiles } from "./nft-draft-finish";
import { nftDrafts } from "./nft-drafts";

// Drafts left behind (a closed tab, a cancelled mint the page never reported): after a day, one that is
// registered on-chain moves to "registered" for the Collections page to finish; any other is deleted with
// its pinned files and site copy. A day is far past the 90 minutes any sent operation can still land.

const STALE_MS = 24 * 3_600_000;
const SWEEP_EVERY_MS = 15 * 60_000;
const BATCH = 10;

export async function sweepNftDrafts(db: Db, now: Date = new Date()) {
  const stale = await nftDrafts(db)
    .find({ state: { $in: ["open", "built", "submitted"] }, updatedAt: { $lte: new Date(now.getTime() - STALE_MS) } })
    .limit(BATCH)
    .toArray();
  let removed = 0;
  for (const draft of stale) {
    try {
      if (draft.mint) {
        const check = await findRegistration(draft.mint.metadataUri);
        if (check.state === "final") {
          await confirmDraft(db, draft, null);
          continue;
        }
        if (check.state === "waiting") continue;
      }
      await removeDraftFiles(db, draft);
      await nftDrafts(db).deleteOne({ _id: draft._id, state: { $in: ["open", "built", "submitted"] } });
      removed += 1;
    } catch (error) {
      console.error("[nft-drafts] sweep failed", String(draft._id), error instanceof Error ? error.message : error);
    }
  }
  return { checked: stale.length, removed };
}

let lastSweepAt = 0;

async function sweepIfDue(now: number = Date.now()) {
  if (isBuildPhase() || process.env.NODE_ENV === "test" || !mintingOpen() || now - lastSweepAt < SWEEP_EVERY_MS) return;
  lastSweepAt = now;
  try {
    await sweepNftDrafts(await getDb(), new Date(now));
  } catch (error) {
    console.error("[nft-drafts] sweep aborted", error instanceof Error ? error.message : error);
  }
}

export function scheduleNftDraftSweep() {
  try {
    after(() => sweepIfDue());
  } catch {
    void sweepIfDue();
  }
}
