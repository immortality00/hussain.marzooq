import type { Db } from "mongodb";
import { revalidatePublicTree } from "@/app/api/_lib/revalidate";
import { adminMediaCategoryHref } from "@/lib/admin-links";
import { marketSalesMessage, type MarketSale } from "@/lib/nft/alert-words/market";
import { MARKET_SALES } from "@/lib/nft/history";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { MAX_OFFER_ALERTS, moreOffersMessage } from "@/lib/nft/watch-alerts";
import { keepMarketOfferAlerts, marketOfferMessages, titlesOf } from "@/lib/server/alerts/market-offers";
import { syncMarketOffers } from "@/lib/server/nft-market-sync";
import { objktEventsAfter, objktNewestEventId } from "@/lib/server/objkt";
import { tzktRoyaltiesPaid } from "@/lib/server/tzkt-market";
import { keepContractAlert } from "./alerting";
import { deliverWatchAlert } from "./deliver";
import { watchStates } from "./state";
import { readWallets } from "./wallets";

// Every run: what collectors do with his artworks on objkt (NFT3k) — new offers there, found on the chain, and sales
// between collectors, from objkt's index of every Tezos marketplace. Each is kept on the Alerts screen and sent. TzKT or
// objkt not answering only makes them late: nothing here stops the watch, and what wasn't read is read next time.

type MarketWatchDoc = {
  _id: string;
  /** The offers already sent, while they are open. */
  told?: number[];
  /** The last marketplace event looked at; absent until the first read. */
  eventCursor?: number;
};

const STATE_ID = `market:${TEZOS_CONTRACTS.network}:${TEZOS_CONTRACTS.collection}`;
const states = (db: Db) => watchStates<MarketWatchDoc>(db);
const save = (db: Db, fields: Partial<Omit<MarketWatchDoc, "_id">>) => states(db).updateOne({ _id: STATE_ID }, { $set: fields }, { upsert: true });

async function checkOffers(db: Db, before: MarketWatchDoc | null, now: Date): Promise<void> {
  const read = await syncMarketOffers(db, now);
  if (read.changed) revalidatePublicTree("/nft");
  const told = new Set(before?.told ?? []);
  const fresh = await marketOfferMessages(db, read, (id) => !told.has(id));
  const kept = [];
  for (const entry of fresh) kept.push({ ...entry, message: await keepContractAlert(db, entry, entry.severity, now) });

  // A stranger can make offers for almost nothing: a flood of them is told in at most MAX_OFFER_ALERTS messages.
  const alone = kept.length > MAX_OFFER_ALERTS ? kept.slice(0, MAX_OFFER_ALERTS - 1) : kept;
  const together = kept.slice(alone.length);
  for (const { message } of alone) await deliverWatchAlert(message, "routine", now);
  if (together.length) await deliverWatchAlert(moreOffersMessage(together.map(({ line }) => line), "on objkt"), "routine", now);

  const open = new Set(read.open);
  const next = [...told, ...kept.map(({ offerId }) => offerId)].filter((id) => open.has(id));
  if (JSON.stringify(next) !== JSON.stringify(before?.told ?? [])) await save(db, { told: next });
  await keepMarketOfferAlerts(db, read, now);
}

async function checkSales(db: Db, before: MarketWatchDoc | null, now: Date): Promise<void> {
  if (before?.eventCursor === undefined) {
    // No history yet: what sold before the watch looked isn't news.
    await save(db, { eventCursor: await objktNewestEventId() });
    return;
  }
  const events = await objktEventsAfter(before.eventCursor);
  if (!events.length) return;
  const sold = events.filter((event) => MARKET_SALES.has(event.type));
  if (sold.length) {
    const hashes = [...new Set(sold.map((event) => event.hash))];
    const [titles, { names }, paid] = await Promise.all([
      titlesOf(db, [...new Set(sold.map((event) => Number(event.tokenId)))]),
      readWallets(),
      Promise.all(hashes.map((hash) => tzktRoyaltiesPaid(hash).catch(() => null))),
    ]);
    const royalties = new Map(hashes.map((hash, index) => [hash, paid[index] ?? null]));
    const sales: MarketSale[] = sold.map((event) => ({ ...event, title: titles.get(Number(event.tokenId)) ?? null, royalty: royalties.get(event.hash) ?? null }));
    const message = marketSalesMessage(sales, names, adminMediaCategoryHref("nft"));
    await deliverWatchAlert(await keepContractAlert(db, { key: `resales:${sold[0]!.id}`, message }, "news", now), "routine", now);
  }
  await save(db, { eventCursor: events[events.length - 1]!.id });
}

export async function checkMarket(db: Db, now: Date): Promise<void> {
  const before = await states(db).findOne({ _id: STATE_ID });
  const checks = await Promise.allSettled([checkOffers(db, before, now), checkSales(db, before, now)]);
  for (const check of checks) {
    if (check.status === "rejected") console.error(`[watch] objkt check: ${check.reason instanceof Error ? check.reason.message : String(check.reason)}`);
  }
}
