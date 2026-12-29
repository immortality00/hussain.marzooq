import type { Db } from "mongodb";
import { adminAlertHref, adminAlertsHref } from "@/lib/admin-links";
import { findingLinks, findingSeverity, type AlertLink, type AlertSource } from "@/lib/alerts";
import { clearAlert, raiseAlert, remindAlert, type AlertInput } from "@/lib/server/alerts/records";
import { uncheckedWords, type FindingRecord, type SourceUpdate } from "@/lib/watch-findings";
import { wholeSentences, type KeyedMessage, type WatchMessage } from "@/lib/watch-message";
import { SOURCE_SUBJECTS, type CheckSource } from "./state";

// What the watch finds, kept on the Alerts screen before it is sent, so the push and the email open the alert itself.
// A record that fails to save never stops an alert going out: it goes with the page it is about instead.

async function kept<T>(what: string, write: () => Promise<T>): Promise<T | null> {
  try {
    return await write();
  } catch (error) {
    console.error(`[alerts] ${what} not kept: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

/** One alert opens itself; several open the Alerts screen; none, the page the message names. */
export function alertsAddress(ids: string[], fallback: string): string {
  const unique = [...new Set(ids)];
  return unique.length === 1 ? adminAlertHref(unique[0]!) : unique.length ? adminAlertsHref() : fallback;
}

/** The alert's own line on the Alerts screen stays short; its lines carry the rest. */
const textOf = ({ title, body, lines }: WatchMessage) => ({ title, body: wholeSentences(body), lines });

function placeLink(url: string): AlertLink {
  if (url.startsWith("/admin/nft")) return { label: "Open on the Collections page", href: url };
  if (url.startsWith("/admin/media?")) return { label: "Open the artwork", href: url };
  if (url.startsWith("/admin/media/list")) return { label: "Open the NFTs", href: url };
  return { label: "Open", href: url };
}

/** A contract operation (serious) or a check's artwork changes and sales (news), kept once: a retried send finds it. */
export async function keepContractAlert(
  db: Db,
  entry: KeyedMessage,
  severity: "serious" | "warning" | "news",
  now: Date
): Promise<WatchMessage> {
  const { message } = entry;
  const links = [placeLink(message.url), ...(message.links ?? []).map(({ lead, href }) => ({ label: lead.replace(/:$/, ""), href }))];
  const input: AlertInput = { key: `contracts:${entry.key}`, severity, source: "contracts", ...textOf(message), links };
  const record = await kept(`“${message.title}”`, () => raiseAlert(db, input, now, { once: true }));
  return record ? { ...message, url: adminAlertHref(record.id) } : message;
}

/** "Can't read your contracts now" stays open (yellow) until TzKT answers again, which ends it. */
export async function keepChecksStopped(db: Db, message: WatchMessage, now: Date): Promise<WatchMessage> {
  const input: AlertInput = { key: "watch:contracts", severity: "warning", source: "watch", ...textOf(message), links: [] };
  const record = await kept(`“${message.title}”`, () => raiseAlert(db, input, now));
  return record ? { ...message, url: adminAlertHref(record.id) } : message;
}

export async function keepChecksBack(db: Db, message: WatchMessage, now: Date): Promise<WatchMessage> {
  const id = await kept(`“${message.title}”`, () => clearAlert(db, "watch:contracts", now));
  return id ? { ...message, url: adminAlertHref(id) } : message;
}

/** News about the watch itself (it works again after it had stopped), kept once. */
export async function keepWatchNews(db: Db, key: string, message: WatchMessage, now: Date): Promise<WatchMessage> {
  const input: AlertInput = { key, severity: "news", source: "watch", ...textOf(message), links: [] };
  const record = await kept(`“${message.title}”`, () => raiseAlert(db, input, now, { once: true }));
  return record ? { ...message, url: adminAlertHref(record.id) } : message;
}

const ALERT_SOURCES: Record<CheckSource, AlertSource> = {
  registry: "domains",
  dns: "domains",
  web: "domains",
  balances: "wallets",
  backup: "watch",
  keys: "watch",
  sky: "watch",
};

function findingInput(source: CheckSource, finding: FindingRecord): AlertInput {
  return {
    key: `finding:${finding.key}`,
    severity: findingSeverity(finding.key),
    source: ALERT_SOURCES[source],
    title: finding.title,
    body: wholeSentences(finding.text),
    lines: [finding.text, ...(finding.detail ? [finding.detail] : [])],
    links: findingLinks(finding.key),
  };
}

/**
 * A check's findings on the Alerts screen, each its own alert: raised, reminded, ended, or the check itself
 * stopped and working again. Returns the update without the reminders of alerts he closed while they stood, and the
 * alerts its message is about.
 */
export async function keepFindings(db: Db, source: CheckSource, update: SourceUpdate, now: Date): Promise<{ update: SourceUpdate; ids: string[] }> {
  const ids: string[] = [];
  const note = (record: { id: string } | string | null) => {
    if (record) ids.push(typeof record === "string" ? record : record.id);
  };

  for (const finding of update.raised) note(await kept(finding.title, () => raiseAlert(db, findingInput(source, finding), now)));
  const reminded: FindingRecord[] = [];
  for (const finding of update.reminded) {
    const record = await kept(finding.title, () => remindAlert(db, findingInput(source, finding), new Date(finding.since), now));
    if (record === "answered") continue;
    note(record);
    reminded.push(finding);
  }
  for (const finding of update.cleared) {
    // One that another message tells ends quietly: read, and no message of its own.
    const told = finding.solved !== null;
    const id = await kept(finding.title, () => clearAlert(db, `finding:${finding.key}`, now, { read: !told }));
    if (told) note(id);
  }

  const checks = `checks:${source}`;
  if (update.unchecked) {
    const { title, text } = uncheckedWords(SOURCE_SUBJECTS[source], update.unchecked);
    const input: AlertInput = { key: checks, severity: "warning", source: "watch", title, body: wholeSentences(text), lines: [text], links: [] };
    note(await kept(input.title, () => raiseAlert(db, input, now)));
  }
  if (update.recovered) note(await kept(checks, () => clearAlert(db, checks, now)));

  return { update: { ...update, reminded }, ids };
}
