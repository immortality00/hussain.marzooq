import { several, type WatchMessage } from "@/lib/watch-message";

// The domain and balance checks' memory (lib/server/watch/checks.ts). A finding alerts once it is found on two runs in
// a row (one odd answer is not an alert), is reminded daily while it stands, and says so when it is gone. A check that
// couldn't run keeps its last findings and alerts only after an hour of failing. Pure, so the rules are tested.

export type Words = { title: string; text: string };

/** A problem a check found: what is wrong (`title`), what it means and what to do (`text`), and what the check saw
 * (`detail`, for the email and the alert). `solved`: what is true again once it is gone; null when another message
 * already tells it. */
export type Finding = Words & { key: string; detail?: string; solved: Words | null };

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

/** A check that hasn't worked for an hour; `subject`: what it checks ("your wallets' balances"). */
export function uncheckedWords(subject: string, reason: string): Words {
  const why = /fetch failed|timeout|aborted/i.test(reason) ? "no answer" : reason.replace(/\.$/, "");
  return { title: `Can't check ${subject}`, text: `It hasn't worked for an hour: ${why}. The site keeps trying and tells you when it works again.` };
}

const recoveredWords = (subject: string): Words => ({ title: "A check works again", text: `The site can check ${subject} as usual.` });

function solvedWords({ title, solved }: FindingRecord): Words {
  // One kept by an earlier version of the site holds a sentence, or nothing.
  const kept: unknown = solved;
  return kept && typeof kept === "object" ? (kept as Words) : { title: `Solved: ${title}`, text: typeof kept === "string" ? kept : "It is right again." };
}

type Part = Words & { detail?: string };

/** One alert for an area's sources (the domains: registry, DNS, the site; or the wallets), or null when nothing to say. */
export function findingsMessage(sources: { subject: string; update: SourceUpdate }[], url: string): WatchMessage | null {
  const raised: Part[] = sources.flatMap((source) => source.update.raised);
  const reminded: Part[] = sources.flatMap((source) => source.update.reminded).map((finding) => ({ ...finding, title: `Reminder: ${finding.title}` }));
  const unchecked: Part[] = sources.flatMap(({ subject, update }) => (update.unchecked ? [uncheckedWords(subject, update.unchecked)] : []));
  const cleared: Part[] = sources.flatMap((source) => source.update.cleared).filter((finding) => finding.solved !== null).map(solvedWords);
  const recovered: Part[] = sources.filter((source) => source.update.recovered).map(({ subject }) => recoveredWords(subject));

  const parts = [...raised, ...reminded, ...unchecked, ...cleared, ...recovered];
  if (!parts.length) return null;

  // The most pressing kind names the message: its own title when there is one of it, else how many.
  const kinds: [Part[], string][] = [
    [raised, "problems found"],
    [reminded, "problems not solved yet"],
    [unchecked, "checks don't work"],
    [cleared, "problems solved"],
    [recovered, "checks work again"],
  ];
  const [first, many] = kinds.find(([kind]) => kind.length)!;
  const title = first.length === 1 ? first[0]!.title : `${first.length} ${many}`;
  const said = (part: Part) => (part.title === title ? part.text : `${part.title}. ${part.text}`);
  return {
    title,
    body: several(parts.map((part) => ({ title: part.title, said: said(part) }))),
    lines: parts.flatMap((part) => [said(part), ...(part.detail ? [part.detail] : [])]),
    url,
  };
}
