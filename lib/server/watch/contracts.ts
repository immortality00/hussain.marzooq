import type { Collection, Db } from "mongodb";
import { adminAlertsHref } from "@/lib/admin-links";
import { hexToText } from "@/lib/nft/ipfs-cid";
import {
  buildWatchAlerts,
  MAX_OFFER_ALERTS,
  moreOffersMessage,
  otherTokens,
  outsideContracts,
  tokenIdOf,
  tokenKey,
  type ContractEvent,
  type ContractFacts,
  type OfferAlert,
  type TokenFacts,
  type WatchAlertContext,
} from "@/lib/nft/watch-alerts";
import { FINAL_DEPTH, TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { namesOutsideLibrary } from "@/lib/server/nft-names";
import {
  tzktBigMapEntries,
  tzktContractEvents,
  tzktContractFacts,
  tzktHeadLevel,
  tzktNewestEventId,
  tzktTokenFacts,
  tzktTransactionOrigins,
} from "@/lib/server/tzkt";
import { dubaiTime, type KeyedMessage, type WatchMessage } from "@/lib/watch-message";
import { keepChecksBack, keepChecksStopped, keepContractAlert } from "./alerting";
import { deliverWatchAlert, undelivered, type WatchAlertKind } from "./deliver";
import { contractsStateId, watchStates, type ContractsWatchDoc } from "./state";
import { readWallets } from "./wallets";

// Every run: the four contracts' events since the last one handled, once their block is final (two blocks on top —
// TzKT itself doesn't wait), become alerts — each kept on the Alerts screen before it is sent, so it opens there. A
// watch with no history starts at the newest final event, silently.

const PAGE_SIZE = 100;
const MAX_PAGES = 5;
const RETRY_FOR_MS = 60 * 60_000;
const FAILING_ALERT_AFTER_MS = 60 * 60_000;
const STATUS_PAGE = adminAlertsHref();

function watched(): string[] {
  const { payout, collection, sale, offers } = TEZOS_CONTRACTS;
  return [payout, collection, sale, offers];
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

/** Each artwork the events are about, by token id: its name, wherever it is known, and its item in the media library. */
async function artworks(db: Db, events: ContractEvent[]): Promise<{ titles: Map<string, string>; mediaIds: Map<string, string> }> {
  const ids = [...new Set(events.map(tokenIdOf).filter((id): id is string => id !== null))];
  const titles = new Map<string, string>();
  const mediaIds = new Map<string, string>();
  if (!ids.length) return { titles, mediaIds };
  const docs = await db
    .collection("media")
    .find({ "nft.onchain.contract": TEZOS_CONTRACTS.collection, "nft.onchain.tokenId": { $in: ids.map(Number) } })
    .project<{ _id: unknown; title?: unknown; nft?: { onchain?: { tokenId?: unknown } } }>({ title: 1, "nft.onchain.tokenId": 1 })
    .toArray();
  for (const doc of docs) {
    const id = doc.nft?.onchain?.tokenId;
    if (typeof id !== "number") continue;
    mediaIds.set(String(id), String(doc._id));
    if (typeof doc.title === "string" && doc.title.trim()) titles.set(String(id), doc.title.trim());
  }
  const unnamed = ids.filter((id) => !titles.has(id)).map(Number);
  for (const [id, name] of await namesOutsideLibrary(db, unnamed, registeredLinks(events))) titles.set(String(id), name);
  return { titles, mediaIds };
}

/** The metadata link each registration among the events carries, by token id. */
function registeredLinks(events: ContractEvent[]): Map<number, string> {
  const links = new Map<number, string>();
  for (const event of events) {
    const hex = event.tag === "registered" ? (event.payload as { metadata_uri?: unknown } | null)?.metadata_uri : null;
    const link = typeof hex === "string" ? hexToText(hex) : null;
    if (link) links.set(Number(tokenIdOf(event)), link);
  }
  return links;
}

/** What is known of the contracts and tokens the events name that aren't the site's. Never keeps an alert back. */
async function outsiders(events: ContractEvent[], names: Map<string, string>) {
  const contracts = new Map<string, ContractFacts>();
  const tokens = new Map<string, TokenFacts>();
  await Promise.all([
    ...outsideContracts(events, names).map(async (address) => {
      const facts = await tzktContractFacts(address).catch(() => null);
      if (facts) contracts.set(address, facts);
    }),
    ...otherTokens(events).map(async ({ contract, tokenId }) => {
      const facts = (await tzktTokenFacts(contract, [tokenId]).catch(() => null))?.get(tokenId);
      if (facts) tokens.set(tokenKey(contract, tokenId), facts);
    }),
  ]);
  return { contracts, tokens };
}

/** The contracts allowed to sell now. Not known never keeps an alert back. */
const sellersNow = (): Promise<Set<string> | undefined> =>
  tzktBigMapEntries(TEZOS_CONTRACTS.collection, "minters").then(
    (entries) => new Set(entries.map(({ key }) => String(key))),
    () => undefined
  );

const STOPPED =
  "TzKT, the service that reads them, hasn't answered for an hour, so sales and votes reach you late. Nothing is lost: you get each one when it answers.";

function stoppedMessage(since: Date, reason: string): WatchMessage {
  return {
    title: "Can't read your contracts now",
    body: STOPPED,
    lines: [STOPPED, `It stopped on ${dubaiTime(since)}. TzKT's last answer: ${reason}`],
    url: STATUS_PAGE,
  };
}

function recoveredMessage(since: Date): WatchMessage {
  return {
    title: "Your contracts can be read again",
    body: `Everything that happened since ${dubaiTime(since)} reaches you now.`,
    lines: [`Everything that happened since ${dubaiTime(since)} reaches you now.`],
    url: STATUS_PAGE,
  };
}

type States = Collection<ContractsWatchDoc>;

async function sendRecovered(db: Db, since: Date, now: Date) {
  await deliverWatchAlert(await keepChecksBack(db, recoveredMessage(since), now), "security", now);
}

async function save(states: States, fields: Omit<ContractsWatchDoc, "_id">) {
  await states.updateOne({ _id: contractsStateId() }, { $set: fields }, { upsert: true });
}

async function recordFailure(db: Db, previous: ContractsWatchDoc | null, now: Date, error: unknown) {
  const states = watchStates<ContractsWatchDoc>(db);
  const reason = error instanceof Error ? error.message : String(error);
  console.error(`[watch] contract check failed: ${reason}`);
  const since = previous?.failingSince ?? now;
  let alerted = previous?.failingAlerted ?? false;
  if (!alerted && now.getTime() - since.getTime() >= FAILING_ALERT_AFTER_MS) {
    const message = await keepChecksStopped(db, stoppedMessage(since, reason), now);
    alerted = !undelivered(await deliverWatchAlert(message, "security", now));
  }
  await states.updateOne(
    { _id: contractsStateId() },
    { $set: { failingSince: since, failingAlerted: alerted }, $setOnInsert: { cursor: null, checkedAt: null, retry: null } },
    { upsert: true }
  );
}

/**
 * Keeps and sends what wasn't sent yet; true when a security alert reached nobody. Control changes are serious,
 * everything else is news.
 */
async function sendAll(
  db: Db,
  entries: KeyedMessage[],
  kind: WatchAlertKind,
  delivered: Set<string>,
  now: Date
): Promise<boolean> {
  let missed = false;
  for (const entry of entries) {
    const { key } = entry;
    if (delivered.has(key)) continue;
    const message = await keepContractAlert(db, entry, kind === "security" ? "serious" : "news", now);
    const delivery = await deliverWatchAlert(message, kind, now);
    if (undelivered(delivery)) {
      missed ||= kind === "security";
      continue;
    }
    delivered.add(key);
  }
  return missed;
}

/** Every new offer keeps its own alert, to answer it; a flood of them is told in at most MAX_OFFER_ALERTS messages. */
async function sendOffers(db: Db, entries: OfferAlert[], delivered: Set<string>, now: Date) {
  const offers: OfferAlert[] = [];
  for (const entry of entries) {
    if (!delivered.has(entry.key)) offers.push({ ...entry, message: await keepContractAlert(db, entry, "warning", now) });
  }
  const alone = offers.length > MAX_OFFER_ALERTS ? offers.slice(0, MAX_OFFER_ALERTS - 1) : offers;
  const together = offers.slice(alone.length);
  const messages = alone.map(({ key, message }) => ({ keys: [key], message }));
  if (together.length) {
    messages.push({ keys: together.map(({ key }) => key), message: moreOffersMessage(together.map(({ line }) => line)) });
  }
  for (const { keys, message } of messages) {
    if (undelivered(await deliverWatchAlert(message, "routine", now))) continue;
    for (const key of keys) delivered.add(key);
  }
}

export async function checkContracts(db: Db, now: Date): Promise<void> {
  const states = watchStates<ContractsWatchDoc>(db);
  const previous = await states.findOne({ _id: contractsStateId() });

  let events: ContractEvent[];
  let origins: Awaited<ReturnType<typeof tzktTransactionOrigins>> = new Map();
  let names = new Map<string, string>();
  let selling: Pick<WatchAlertContext, "paused" | "sellers"> = {};
  try {
    if (previous?.cursor == null) {
      const cursor = await tzktNewestEventId(watched(), (await tzktHeadLevel()) - FINAL_DEPTH);
      await save(states, { cursor, checkedAt: now, failingSince: null, failingAlerted: false, retry: null });
      console.info(`[watch] contracts watched from event ${cursor}`);
      if (previous?.failingAlerted && previous.failingSince) await sendRecovered(db, previous.failingSince, now);
      return;
    }
    events = await readFinalEvents(previous.cursor, previous.retry?.toId ?? null);
    if (events.length) {
      const ids = events.map((event) => event.transactionId).filter((id): id is number => id !== null);
      const [found, wallets, sellers] = await Promise.all([tzktTransactionOrigins(ids), readWallets(), sellersNow()]);
      origins = found;
      names = wallets.names;
      selling = { paused: wallets.paused, sellers };
    }
  } catch (error) {
    await recordFailure(db, previous, now, error);
    return;
  }

  if (previous.failingAlerted && previous.failingSince) await sendRecovered(db, previous.failingSince, now);

  if (!events.length) {
    await save(states, { cursor: previous.cursor, checkedAt: now, failingSince: null, failingAlerted: false, retry: null });
    return;
  }

  const [known, outside] = await Promise.all([artworks(db, events), outsiders(events, names)]);
  const alerts = buildWatchAlerts(events, { origins, names, ...known, ...outside, ...selling });
  const delivered = new Set(previous.retry?.delivered ?? []);
  const missedSecurity = await sendAll(db, alerts.security, "security", delivered, now);
  await sendOffers(db, alerts.offers, delivered, now);
  await sendAll(db, alerts.routine, "routine", delivered, now);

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
