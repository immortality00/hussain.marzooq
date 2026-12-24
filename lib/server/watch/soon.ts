import { after } from "next/server";
import { FINAL_DEPTH } from "@/lib/nft/tezos-contracts";
import { getDb } from "@/lib/server/db";
import { claimDuplicateWindow, consumeFixedWindowRateLimit } from "@/lib/server/request-guards";
import { tzktHeadLevel } from "@/lib/server/tzkt";
import { checkContracts } from "./contracts";
import { watchRunsHere, withLease } from "./state";

// A sale or an offer confirmed on the site is alerted within seconds, not at the watch's next run (Hussain, NFT3i:
// "not a very efficient alert system if i will get things late"). The same check, holding the same lease and moving the
// same cursor, so nothing is alerted twice; whatever this misses, the run every 2 minutes finds.

const WINDOW_MS = 10 * 60_000;
/** Past this many in 10 minutes (a busy drop, or someone replaying old operations) the scheduled runs sum them up. */
const CHECKS_PER_WINDOW = 20;
/**
 * Two blocks take about 12 seconds. A check that hasn't started by this, by the clock, is left to the scheduled run: the
 * whole invocation has 60 seconds, and one cut off between sending an alert and noting it would send it again.
 */
const START_WITHIN_MS = 30_000;
const LOOK_EVERY_MS = 3_000;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Waits until every block TzKT has now is final (FINAL_DEPTH more on top of it), or the deadline has passed. */
async function untilFinal(deadline: number): Promise<void> {
  const target = (await tzktHeadLevel()) + FINAL_DEPTH;
  let head = 0;
  while (head < target && Date.now() < deadline) {
    await wait(LOOK_EVERY_MS);
    head = await tzktHeadLevel();
  }
}

/**
 * Checks the contracts' events once the operation TzKT just showed is final. Only where the scheduled watch runs: a test
 * server on another database never sends alerts of its own. Never throws.
 */
export async function checkContractsSoon(hash: string): Promise<void> {
  const deadline = Date.now() + START_WITHIN_MS;
  try {
    const db = await getDb();
    if (!(await watchRunsHere(db, new Date()))) return;
    // One operation can be confirmed by several requests at once (each artwork of a group).
    const { duplicated } = await claimDuplicateWindow({ bucket: "watch-soon", key: hash, windowMs: WINDOW_MS });
    if (duplicated) return;
    const limit = await consumeFixedWindowRateLimit({ bucket: "watch-soon-site", key: "all", limit: CHECKS_PER_WINDOW, windowMs: WINDOW_MS });
    if (limit.limited) return;

    await untilFinal(deadline);
    // Another run holding the lease lasts a second or so: this one takes its turn after it.
    while (Date.now() < deadline) {
      const now = new Date();
      if (await withLease(db, now, () => checkContracts(db, now))) return;
      await wait(LOOK_EVERY_MS);
    }
  } catch (error) {
    console.error(`[watch] check after an operation failed: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/** After the answer, inside the same invocation (Netlify waits for it). Never fails the confirmation it follows. */
export function scheduleContractCheck(hash: string): void {
  try {
    after(() => checkContractsSoon(hash));
  } catch (error) {
    console.error(`[watch] check after an operation not scheduled: ${error instanceof Error ? error.message : String(error)}`);
  }
}
