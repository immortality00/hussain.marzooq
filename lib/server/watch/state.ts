import type { Db } from "mongodb";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import type { SourceState } from "@/lib/watch-findings";

// The watch's own records in "watch_state", one document each: the lease that keeps two runs apart, where the contract
// check got to, and what the domain and balance checks found. Its alerts are kept on the Alerts screen ("admin_alerts",
// lib/server/alerts). Nothing in it is an asset; the daily backup keeps it.

export type CheckSource = "registry" | "dns" | "web" | "balances";

export type LeaseDoc = { _id: "lease"; until: Date };

export type ContractsWatchDoc = {
  _id: string;
  /** The last event handled; null until the first successful read. */
  cursor: number | null;
  /** The last time the events were read. */
  checkedAt: Date | null;
  failingSince: Date | null;
  failingAlerted: boolean;
  /** A security alert that reached nobody: the same events are checked again, up to `toId`, without resending what
   * was delivered. */
  retry: { toId: number; since: Date; delivered: string[] } | null;
};

export type ChecksWatchDoc = {
  _id: "checks";
  runAt: Date;
  sources: Partial<Record<CheckSource, SourceState>>;
};

export function watchStates<T extends { _id: string }>(db: Db) {
  return db.collection<T>("watch_state");
}

/** One record per network and collection, so a move to mainnet starts its own history. */
export function contractsStateId(): string {
  return `contracts:${TEZOS_CONTRACTS.network}:${TEZOS_CONTRACTS.collection}`;
}

const LEASE_MS = 90_000;
const CONTRACTS_STALE_MS = 15 * 60_000;

/** Takes the run for 90 seconds (longer than a function may run), or returns false while another run holds it. */
export async function claimLease(db: Db, now: Date): Promise<boolean> {
  const leases = watchStates<LeaseDoc>(db);
  await leases.updateOne({ _id: "lease" }, { $setOnInsert: { until: new Date(0) } }, { upsert: true });
  const claimed = await leases.findOneAndUpdate(
    { _id: "lease", until: { $lt: now } },
    { $set: { until: new Date(now.getTime() + LEASE_MS) } }
  );
  return claimed !== null;
}

export async function releaseLease(db: Db): Promise<void> {
  await watchStates<LeaseDoc>(db).updateOne({ _id: "lease" }, { $set: { until: new Date(0) } });
}

/** Runs `task` while holding the lease, so no two runs alert the same event; false when another run holds it. */
export async function withLease(db: Db, now: Date, task: () => Promise<unknown>): Promise<boolean> {
  if (!(await claimLease(db, now))) return false;
  try {
    await task();
  } finally {
    await releaseLease(db);
  }
  return true;
}

/** Whether the scheduled watch runs against this database: it checked the contracts in the last 15 minutes. */
export async function watchRunsHere(db: Db, now: Date): Promise<boolean> {
  const contracts = await watchStates<ContractsWatchDoc>(db).findOne({ _id: contractsStateId() });
  return Boolean(contracts?.checkedAt && now.getTime() - contracts.checkedAt.getTime() <= CONTRACTS_STALE_MS);
}

export type WatchStatus =
  | { state: "unchecked" }
  | { state: "ok" }
  | { state: "attention"; contractsStoppedAt: string | null; checksStoppedAt: string | null; problems: string[] };

const CHECKS_STALE_MS = 30 * 60_000;

export const SOURCE_LABELS: Record<CheckSource, string> = {
  registry: "The domains' registry records",
  dns: "The domains' DNS records",
  web: "The site's addresses and certificate",
  balances: "The wallets' balances",
};

/**
 * How the watch is doing: a check that hasn't run for a while (no contract check for 15 minutes, no domain and wallet
 * check for 30), and the findings it alerted. The admin's data check turns a stopped check into an alert
 * (lib/server/alerts/attention.ts) — the watch can't say so itself when it isn't running.
 */
export function watchStatusOf(
  contracts: ContractsWatchDoc | null,
  checks: ChecksWatchDoc | null,
  now: Date
): WatchStatus {
  if (!contracts?.checkedAt && !checks) return { state: "unchecked" };

  const contractsStoppedAt =
    contracts?.checkedAt && now.getTime() - contracts.checkedAt.getTime() > CONTRACTS_STALE_MS ? contracts.checkedAt.toISOString() : null;
  const checksStoppedAt = checks && now.getTime() - checks.runAt.getTime() > CHECKS_STALE_MS ? checks.runAt.toISOString() : null;

  const problems: string[] = [];
  for (const [source, state] of Object.entries(checks?.sources ?? {}) as [CheckSource, SourceState][]) {
    for (const finding of state.findings) if (finding.alertedAt) problems.push(finding.text);
    if (state.uncheckedAlertedAt) problems.push(`${SOURCE_LABELS[source]} can't be checked.`);
  }

  if (!contractsStoppedAt && !checksStoppedAt && problems.length === 0) return { state: "ok" };
  return { state: "attention", contractsStoppedAt, checksStoppedAt, problems };
}

export async function readWatchStatus(db: Db, now: Date): Promise<WatchStatus> {
  const [contracts, checks] = await Promise.all([
    watchStates<ContractsWatchDoc>(db).findOne({ _id: contractsStateId() }),
    watchStates<ChecksWatchDoc>(db).findOne({ _id: "checks" }),
  ]);
  return watchStatusOf(contracts, checks, now);
}
