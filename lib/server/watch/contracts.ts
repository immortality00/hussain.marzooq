import type { Collection, Db } from "mongodb";
import { buildWatchAlerts, tokenIdOf, type ContractEvent } from "@/lib/nft/watch-alerts";
import { FINAL_DEPTH, TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { tzktContractEvents, tzktHeadLevel, tzktNewestEventId, tzktTransactionOrigins } from "@/lib/server/tzkt";
import { dubaiTime, type KeyedMessage, type WatchMessage } from "@/lib/watch-message";
import { deliverWatchAlert, undelivered, type WatchAlertKind } from "./deliver";
import { contractsStateId, watchStates, type ContractsWatchDoc } from "./state";
import { readWallets } from "./wallets";

// Every run: the three contracts' events since the last one handled, once their block is final (two blocks on top —
// TzKT itself doesn't wait), become alerts. A watch with no history starts at the newest final event, silently.

const PAGE_SIZE = 100;
const MAX_PAGES = 5;
const RETRY_FOR_MS = 60 * 60_000;
const FAILING_ALERT_AFTER_MS = 60 * 60_000;
const STATUS_PAGE = "/admin/dashboard";

function watched(): string[] {
  const { payout, collection, sale } = TEZOS_CONTRACTS;
  return [payout, collection, sale];
}

/** The final events after `cursor`, oldest first: up to 500 a run, and never past `upTo` while a retry runs. */
export async function readFinalEvents(cursor: number, upTo: number | null): Promise<ContractEvent[]> {
  const found: ContractEvent[] = [];
  let after = cursor;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const { events, head } = await tzktContractEvents(watched(), after, PAGE_SIZE);
    const finalLevel = head - FINAL_DEPTH;
    for (const event of events) {
      if (event.level > finalLevel || (upTo !== null && event.id > upTo)) return found;
      found.push(event);
    }
    if (events.length < PAGE_SIZE) return found;
    after = events[events.length - 1]!.id;
  }
  return found;
}

async function artworkTitles(db: Db, events: ContractEvent[]): Promise<Map<string, string>> {
  const ids = [...new Set(events.map(tokenIdOf).filter((id): id is string => id !== null))];
  const titles = new Map<string, string>();
  if (!ids.length) return titles;
  const docs = await db
    .collection("media")
    .find({ "nft.onchain.contract": TEZOS_CONTRACTS.collection, "nft.onchain.tokenId": { $in: ids.map(Number) } })
    .project<{ title?: unknown; nft?: { onchain?: { tokenId?: unknown } } }>({ title: 1, "nft.onchain.tokenId": 1 })
    .toArray();
  for (const doc of docs) {
    const id = doc.nft?.onchain?.tokenId;
    if (typeof id === "number" && typeof doc.title === "string" && doc.title.trim()) titles.set(String(id), doc.title.trim());
  }
  return titles;
}

function stoppedMessage(since: Date, reason: string): WatchMessage {
  return {
    title: "Contract checks stopped",
    body: "TzKT hasn't answered for an hour: votes and sales aren't being checked.",
    lines: [
      `The contracts' events couldn't be read from TzKT since ${dubaiTime(since)}. The last answer: ${reason}`,
      "Nothing is lost: once TzKT answers, every event since the last check is checked and alerted.",
    ],
    url: STATUS_PAGE,
  };
}

function recoveredMessage(since: Date): WatchMessage {
  return {
    title: "Contract checks work again",
    body: `TzKT answers again. Every event since ${dubaiTime(since)} is checked now.`,
    lines: [`TzKT answers again. Every event since ${dubaiTime(since)} is being checked now; anything found is alerted.`],
    url: STATUS_PAGE,
  };
}

type States = Collection<ContractsWatchDoc>;

async function save(states: States, fields: Omit<ContractsWatchDoc, "_id">) {
  await states.updateOne({ _id: contractsStateId() }, { $set: fields }, { upsert: true });
}

async function recordFailure(states: States, previous: ContractsWatchDoc | null, now: Date, error: unknown) {
  const reason = error instanceof Error ? error.message : String(error);
  console.error(`[watch] contract check failed: ${reason}`);
  const since = previous?.failingSince ?? now;
  let alerted = previous?.failingAlerted ?? false;
  if (!alerted && now.getTime() - since.getTime() >= FAILING_ALERT_AFTER_MS) {
    alerted = !undelivered(await deliverWatchAlert(stoppedMessage(since, reason), "security", now));
  }
  await states.updateOne(
    { _id: contractsStateId() },
    { $set: { failingSince: since, failingAlerted: alerted }, $setOnInsert: { cursor: null, checkedAt: null, retry: null } },
    { upsert: true }
  );
}

/** Sends what wasn't sent yet; true when a security alert reached nobody. */
async function sendAll(entries: KeyedMessage[], kind: WatchAlertKind, delivered: Set<string>, now: Date): Promise<boolean> {
  let missed = false;
  for (const { key, message } of entries) {
    if (delivered.has(key)) continue;
    const delivery = await deliverWatchAlert(message, kind, now);
    if (undelivered(delivery)) {
      missed ||= kind === "security";
      continue;
    }
    delivered.add(key);
  }
  return missed;
}

export async function checkContracts(db: Db, now: Date): Promise<void> {
  const states = watchStates<ContractsWatchDoc>(db);
  const previous = await states.findOne({ _id: contractsStateId() });

  let events: ContractEvent[];
  let origins: Awaited<ReturnType<typeof tzktTransactionOrigins>> = new Map();
  let names = new Map<string, string>();
  try {
    if (previous?.cursor == null) {
      const cursor = await tzktNewestEventId(watched(), (await tzktHeadLevel()) - FINAL_DEPTH);
      await save(states, { cursor, checkedAt: now, failingSince: null, failingAlerted: false, retry: null });
      console.info(`[watch] contracts watched from event ${cursor}`);
      if (previous?.failingAlerted && previous.failingSince) await deliverWatchAlert(recoveredMessage(previous.failingSince), "security", now);
      return;
    }
    events = await readFinalEvents(previous.cursor, previous.retry?.toId ?? null);
    if (events.length) {
      const ids = events.map((event) => event.transactionId).filter((id): id is number => id !== null);
      const [found, wallets] = await Promise.all([tzktTransactionOrigins(ids), readWallets()]);
      origins = found;
      names = wallets.names;
    }
  } catch (error) {
    await recordFailure(states, previous, now, error);
    return;
  }

  if (previous.failingAlerted && previous.failingSince) {
    await deliverWatchAlert(recoveredMessage(previous.failingSince), "security", now);
  }

  if (!events.length) {
    await save(states, { cursor: previous.cursor, checkedAt: now, failingSince: null, failingAlerted: false, retry: null });
    return;
  }

  const alerts = buildWatchAlerts(events, { origins, names, titles: await artworkTitles(db, events) });
  const delivered = new Set(previous.retry?.delivered ?? []);
  const missedSecurity = await sendAll(alerts.security, "security", delivered, now);
  await sendAll(alerts.routine, "routine", delivered, now);

  const lastId = events[events.length - 1]!.id;
  const retrySince = previous.retry?.since ?? now;
  if (missedSecurity && now.getTime() - retrySince.getTime() < RETRY_FOR_MS) {
    await save(states, {
      cursor: previous.cursor,
      checkedAt: now,
      failingSince: null,
      failingAlerted: false,
      retry: { toId: lastId, since: retrySince, delivered: [...delivered] },
    });
    return;
  }
  if (missedSecurity) console.error(`[watch] contract alerts up to event ${lastId} reached nobody for an hour; moving on`);
  await save(states, { cursor: lastId, checkedAt: now, failingSince: null, failingAlerted: false, retry: null });
}
