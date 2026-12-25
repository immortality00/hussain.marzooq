import { cut, PUSH_BODY_MAX, type WatchMessage } from "@/lib/watch-message";

// The domain and balance checks' memory (lib/server/watch/checks.ts). A finding alerts once it is found on two runs in
// a row (one odd answer is not an alert), is reminded daily while it stands, and says so when it is gone. A check that
// couldn't run keeps its last findings and alerts only after an hour of failing. Pure, so the rules are tested.

/** A problem a check found. `text` names it in words that don't change while it lasts (the dashboard shows it); `detail`
 * is what the alert adds. `solved` says what is true again once it is gone; null when another message already tells it. */
export type Finding = { key: string; title: string; text: string; detail?: string; solved: string | null };

export type FindingRecord = Finding & { since: string; runs: number; alertedAt: string | null };

export type SourceState = { findings: FindingRecord[]; uncheckedSince: string | null; uncheckedAlertedAt: string | null };

export type SourceResult = { ok: true; findings: Finding[] } | { ok: false; error: string };

export type SourceUpdate = {
  /** The state to keep once this run's alert has been sent. */
  state: SourceState;
  /** The same state as if nothing had been alerted: kept when the alert reached nobody, so the next run sends it. */
  unmarked: SourceState;
  raised: FindingRecord[];
  reminded: FindingRecord[];
  cleared: FindingRecord[];
  /** Why the check can't run, once it has failed for an hour (and once a day after that). */
  unchecked: string | null;
  recovered: boolean;
};

export const ALERT_AFTER_RUNS = 2;
const REMIND_EVERY_MS = 24 * 60 * 60_000;
const UNCHECKED_ALERT_AFTER_MS = 60 * 60_000;

const EMPTY: SourceState = { findings: [], uncheckedSince: null, uncheckedAlertedAt: null };
const since = (iso: string, now: Date) => now.getTime() - Date.parse(iso);

export function updateSource(previous: SourceState | undefined, result: SourceResult, now: Date): SourceUpdate {
  const before = previous ?? EMPTY;
  const at = now.toISOString();

  if (!result.ok) {
    const uncheckedSince = before.uncheckedSince ?? at;
    const last = before.uncheckedAlertedAt;
    const due = last ? since(last, now) >= REMIND_EVERY_MS : since(uncheckedSince, now) >= UNCHECKED_ALERT_AFTER_MS;
    const unmarked = { findings: before.findings, uncheckedSince, uncheckedAlertedAt: last };
    return {
      state: due ? { ...unmarked, uncheckedAlertedAt: at } : unmarked,
      unmarked,
      raised: [],
      reminded: [],
      cleared: [],
      unchecked: due ? result.error : null,
      recovered: false,
    };
  }

  const known = new Map(before.findings.map((finding) => [finding.key, finding]));
  const raised: FindingRecord[] = [];
  const reminded: FindingRecord[] = [];
  const kept: FindingRecord[] = [];
  const unmarked: FindingRecord[] = [];
  for (const finding of result.findings) {
    const old = known.get(finding.key);
    const record: FindingRecord = { ...finding, since: old?.since ?? at, runs: (old?.runs ?? 0) + 1, alertedAt: old?.alertedAt ?? null };
    unmarked.push(record);
    if (!record.alertedAt && record.runs >= ALERT_AFTER_RUNS) {
      raised.push({ ...record, alertedAt: at });
      kept.push({ ...record, alertedAt: at });
    } else if (record.alertedAt && since(record.alertedAt, now) >= REMIND_EVERY_MS) {
      reminded.push({ ...record, alertedAt: at });
      kept.push({ ...record, alertedAt: at });
    } else {
      kept.push(record);
    }
  }
  const present = new Set(result.findings.map((finding) => finding.key));
  return {
    state: { findings: kept, uncheckedSince: null, uncheckedAlertedAt: null },
    unmarked: { findings: unmarked, uncheckedSince: null, uncheckedAlertedAt: null },
    raised,
    reminded,
    cleared: before.findings.filter((finding) => !present.has(finding.key) && finding.alertedAt),
    unchecked: null,
    recovered: Boolean(before.uncheckedAlertedAt),
  };
}

const withDetail = (finding: Finding) => (finding.detail ? `${finding.text} ${finding.detail}` : finding.text);

/** One alert for an area's sources (the domains: registry, DNS, the site; or the wallets), or null when nothing to say. */
export function findingsMessage(sources: { label: string; update: SourceUpdate }[], url: string): WatchMessage | null {
  const raised = sources.flatMap((source) => source.update.raised);
  const reminded = sources.flatMap((source) => source.update.reminded);
  const cleared = sources.flatMap((source) => source.update.cleared).filter((finding) => finding.solved !== null);
  const unchecked = sources.filter((source) => source.update.unchecked);
  const recovered = sources.filter((source) => source.update.recovered);

  const lines = [
    ...raised.map(withDetail),
    ...reminded.map((finding) => `Still open: ${withDetail(finding)}`),
    ...unchecked.map((source) => `${source.label} couldn't be checked for an hour: ${source.update.unchecked}`),
    // A finding kept by an earlier version of the site has no such sentence.
    ...cleared.map((finding) => finding.solved ?? `“${finding.title}” is solved.`),
    ...recovered.map((source) => `${source.label} can be checked again.`),
  ];
  if (!lines.length) return null;

  const title = raised.length
    ? raised.length === 1
      ? raised[0]!.title
      : `${raised.length} problems found`
    : reminded.length
      ? reminded.length === 1
        ? `Still open — ${reminded[0]!.title}`
        : `${reminded.length} problems still open`
      : unchecked.length
        ? "Checks stopped"
        : cleared.length === 1
          ? `Solved — ${cleared[0]!.title}`
          : cleared.length
            ? `${cleared.length} problems solved`
            : "Checks work again";
  return { title, body: cut(lines.join(" "), PUSH_BODY_MAX), lines, url };
}
