import type { Db } from "mongodb";
import { adminAlertsHref, adminNftHref } from "@/lib/admin-links";
import { findingsMessage, updateSource, type SourceResult, type SourceUpdate } from "@/lib/watch-findings";
import { alertsAddress, keepFindings } from "./alerting";
import { checkBackup } from "./backup";
import { checkBalances } from "./balances";
import { deliverWatchAlert, undelivered } from "./deliver";
import { checkDns, checkRegistry, checkWeb } from "./domains";
import { checkKeys } from "./keys";
import { checkSky } from "./sky";
import { SOURCE_SUBJECTS, watchStates, type CheckSource, type ChecksWatchDoc } from "./state";

// The checks that run every 10 minutes (every fifth run of the watch): the domains, the wallets' balances, the daily
// backup, the day the Pinata key ends, and the weather of "The Dancer of Your Sky". Each source keeps its findings (lib/watch-findings.ts), each finding its own alert on the Alerts screen; each area sends
// at most one push and email a run, opening the alert it is about (the Alerts screen when several).

const CHECK_EVERY_MS = 9.5 * 60_000;

const AREAS: { sources: CheckSource[]; url: string }[] = [
  { sources: ["registry", "dns", "web"], url: adminAlertsHref() },
  { sources: ["balances"], url: adminNftHref("wallets") },
  { sources: ["backup"], url: adminAlertsHref() },
  { sources: ["keys"], url: adminAlertsHref() },
  { sources: ["sky"], url: adminAlertsHref() },
];

async function settle(check: () => Promise<SourceResult>): Promise<SourceResult> {
  try {
    return await check();
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function runPeriodicChecks(db: Db, now: Date): Promise<void> {
  const states = watchStates<ChecksWatchDoc>(db);
  const previous = await states.findOne({ _id: "checks" });
  if (previous && now.getTime() - previous.runAt.getTime() < CHECK_EVERY_MS) return;

  const [registry, dns, web, balances, backup, keys, sky] = await Promise.all([
    settle(() => checkRegistry(now)),
    settle(checkDns),
    settle(() => checkWeb(now)),
    settle(checkBalances),
    settle(() => checkBackup(now)),
    settle(() => checkKeys(now)),
    settle(() => checkSky(db, now)),
  ]);
  const results: Record<CheckSource, SourceResult> = { registry, dns, web, balances, backup, keys, sky };
  const updates = Object.fromEntries(
    (Object.keys(results) as CheckSource[]).map((source) => [source, updateSource(previous?.sources[source], results[source], now)])
  ) as Record<CheckSource, SourceUpdate>;

  const sources: ChecksWatchDoc["sources"] = {};
  for (const area of AREAS) {
    const ids: string[] = [];
    const shown: { subject: string; update: SourceUpdate }[] = [];
    for (const source of area.sources) {
      const kept = await keepFindings(db, source, updates[source], now);
      ids.push(...kept.ids);
      shown.push({ subject: SOURCE_SUBJECTS[source], update: kept.update });
    }
    const message = findingsMessage(shown, alertsAddress(ids, area.url));
    const reached = message ? !undelivered(await deliverWatchAlert(message, "security", now)) : true;
    for (const source of area.sources) sources[source] = reached ? updates[source].state : updates[source].unmarked;
  }
  for (const [source, result] of Object.entries(results)) {
    if (!result.ok) console.error(`[watch] ${source} check failed: ${result.error}`);
  }

  await states.updateOne({ _id: "checks" }, { $set: { runAt: now, sources } }, { upsert: true });
}
