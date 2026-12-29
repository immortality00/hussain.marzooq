import { getDb } from "@/lib/server/db";
import { runPeriodicChecks } from "./checks";
import { checkContracts } from "./contracts";
import { checkMarket } from "./market";
import { runSiteUpkeep } from "./site";
import { withLease } from "./state";
import { holdStoppedEmail } from "./stopped-email";

/**
 * One run of the watch (POST /api/watch, every 2 minutes): the contracts' new events, offers and sales of his
 * artworks on objkt, the site's upkeep (pages whose
 * content changed with the clock, missing video thumbnails, the NFT chain sync), and every 10 minutes the domains, the
 * wallets' balances, the daily backup and the weather of "The Dancer of Your Sky". Never throws — a failure is logged and the next run tries again. A run whose
 * checks broke counts as none: an hour without one that works, and the email that waits at Resend goes out.
 */
export async function runWatch(now: Date = new Date()): Promise<void> {
  try {
    const db = await getDb();
    const ran = await withLease(db, now, async () => {
      const checks = await Promise.allSettled([checkContracts(db, now), checkMarket(db, now), runPeriodicChecks(db, now), runSiteUpkeep(db, now)]);
      const broken = checks.filter((check) => check.status === "rejected");
      for (const { reason } of broken) console.error("[watch] check failed:", reason);
      if (broken.length) return;
      await holdStoppedEmail(db, now).catch((error) => console.error("[watch] the email for stopped checks:", error));
    });
    if (!ran) console.info("[watch] another run is still going; skipped");
  } catch (error) {
    console.error("[watch] run failed:", error);
  }
}
