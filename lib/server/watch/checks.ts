import type { Db } from "mongodb";
import { findingsMessage, updateSource, type SourceResult, type SourceUpdate } from "@/lib/watch-findings";
import { checkBalances } from "./balances";
import { deliverWatchAlert, undelivered } from "./deliver";
import { checkDns, checkRegistry, checkWeb } from "./domains";
import { SOURCE_LABELS, watchStates, type CheckSource, type ChecksWatchDoc } from "./state";

// The checks that run every 10 minutes (every fifth run of the watch): the domains and the wallets' balances. Each
// source keeps its findings (lib/watch-findings.ts); each area sends at most one alert a run.

const CHECK_EVERY_MS = 9.5 * 60_000;

const AREAS: { sources: CheckSource[]; url: string }[] = [
  { sources: ["registry", "dns", "web"], url: "/admin/dashboard" },
  { sources: ["balances"], url: "/admin/nft" },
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

  const [registry, dns, web, balances] = await Promise.all([
    settle(() => checkRegistry(now)),
    settle(checkDns),
    settle(() => checkWeb(now)),
    settle(checkBalances),
  ]);
  const results: Record<CheckSource, SourceResult> = { registry, dns, web, balances };
  const updates = Object.fromEntries(
    (Object.keys(results) as CheckSource[]).map((source) => [source, updateSource(previous?.sources[source], results[source], now)])
  ) as Record<CheckSource, SourceUpdate>;

  const sources: ChecksWatchDoc["sources"] = {};
  for (const area of AREAS) {
    const message = findingsMessage(
      area.sources.map((source) => ({ label: SOURCE_LABELS[source], update: updates[source] })),
      area.url
    );
    const reached = message ? !undelivered(await deliverWatchAlert(message, "security", now)) : true;
    for (const source of area.sources) sources[source] = reached ? updates[source].state : updates[source].unmarked;
  }
  for (const [source, result] of Object.entries(results)) {
    if (!result.ok) console.error(`[watch] ${source} check failed: ${result.error}`);
  }

  await states.updateOne({ _id: "checks" }, { $set: { runAt: now, sources } }, { upsert: true });
}
