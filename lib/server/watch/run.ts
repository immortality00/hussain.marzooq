import { getDb } from "@/lib/server/db";
import { runPeriodicChecks } from "./checks";
import { checkContracts } from "./contracts";
import { runSiteUpkeep } from "./site";
import { withLease } from "./state";

/**
 * One run of the watch (POST /api/watch, every 2 minutes): the contracts' new events, the site's upkeep (pages whose
 * content changed with the clock, missing video thumbnails, the NFT chain sync), and every 10 minutes the domains and
 * the wallets' balances. Never throws — a failure is logged and the next run tries again.
 */
export async function runWatch(now: Date = new Date()): Promise<void> {
  try {
    const db = await getDb();
    const ran = await withLease(db, now, async () => {
      const results = await Promise.allSettled([checkContracts(db, now), runPeriodicChecks(db, now), runSiteUpkeep(db, now)]);
      for (const result of results) {
        if (result.status === "rejected") console.error("[watch] check failed:", result.reason);
      }
    });
    if (!ran) console.info("[watch] another run is still going; skipped");
  } catch (error) {
    console.error("[watch] run failed:", error);
  }
}
