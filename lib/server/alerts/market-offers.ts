import type { Db } from "mongodb";
import { adminNftHref } from "@/lib/admin-links";
import { tellMarketOffer, type MarketOfferNews } from "@/lib/nft/alert-words/market";
import { objktTokenUrl, TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { TEST_NOTE } from "@/lib/nft/watch-alerts";
import type { KeyedMessage } from "@/lib/watch-message";
import { artworkTitles, unnamedArtwork } from "../nft-names";
import type { MarketRead } from "../nft-market-offers";
import { tzktWalletTokens } from "../tzkt";
import { keepContractAlert } from "../watch/alerting";
import { readWallets } from "../watch/wallets";
import { alertRecords, clearAlert } from "./records";

// Each offer collectors make on objkt (NFT3k) has its alert, whoever sees it first: the watch, which also sends it, the
// admin's own reads, or a visitor's page (whatever calls syncMarketOffers keeps them: test/nft-market-offers.test.ts). One
// he can answer (his admin wallet holds a copy, and didn't make it) is there to look at; any other is news.

const KEY = `objkt-offer:${TEZOS_CONTRACTS.objktMarketplace}:`;
const recordKey = (offerId: number) => `contracts:${KEY}${offerId}`;

export type MarketOfferMessage = KeyedMessage & { offerId: number; line: string; severity: "warning" | "news" };

/** The messages for these offers, by what they are for and who can accept them. Asks nothing with none. */
export async function marketOfferMessages(db: Db, read: MarketRead, wanted: (offerId: number) => boolean): Promise<MarketOfferMessage[]> {
  const offers = [
    ...[...read.byToken].flatMap(([tokenId, list]) => list.map((offer) => ({ ...offer, tokenId: tokenId as number | null }))),
    ...read.anyArtwork.map(({ id, maker, amountMutez, currency, expiry }) => ({ id, maker, amountMutez, currency, expiry, tokenId: null })),
  ].filter((offer) => wanted(offer.id));
  if (!offers.length) return [];

  const tokenIds = [...new Set(offers.flatMap(({ tokenId }) => (tokenId === null ? [] : [tokenId])))];
  const [titles, { names, wallets }] = await Promise.all([titlesOf(db, tokenIds), readWallets()]);
  const admins = wallets.filter((wallet) => wallet.roles.includes("admin"));
  const held = await Promise.all(
    admins.map(async ({ address }) => ({ address, tokens: await tzktWalletTokens(address, TEZOS_CONTRACTS.collection) }))
  );
  return offers
    .sort((a, b) => a.id - b.id)
    .map((offer) => {
      // A wallet can't accept an offer it made itself.
      const able = held.filter(({ address }) => address !== offer.maker);
      const mine = offer.tokenId === null ? 0 : able.reduce((sum, { tokens }) => sum + (tokens.get(String(offer.tokenId)) ?? 0), 0);
      const news: MarketOfferNews = { ...offer, title: offer.tokenId === null ? null : (titles.get(offer.tokenId) ?? null), mine };
      const words = tellMarketOffer(news, names);
      return {
        key: `${KEY}${offer.id}`,
        offerId: offer.id,
        line: words.line,
        severity: mine > 0 ? ("warning" as const) : ("news" as const),
        message: {
          title: words.title,
          body: words.text,
          lines: [words.text, ...(TEST_NOTE ? [TEST_NOTE.trim()] : [])],
          links: offer.tokenId === null ? [] : [{ lead: "The artwork on objkt:", href: objktTokenUrl(offer.tokenId) }],
          url: adminNftHref("offers"),
        },
      };
    });
}

/** Each artwork's name, by token id; one nobody can name is missing. */
export async function titlesOf(db: Db, tokenIds: number[]): Promise<Map<number, string>> {
  if (!tokenIds.length) return new Map();
  const docs = await db
    .collection("media")
    .find({ "nft.onchain.contract": TEZOS_CONTRACTS.collection, "nft.onchain.tokenId": { $in: tokenIds } })
    .project<{ title?: unknown; nft: { onchain: { tokenId: number } } }>({ title: 1, "nft.onchain.tokenId": 1 })
    .toArray();
  const titles = await artworkTitles(db, tokenIds, new Map(docs.map((doc) => [doc.nft.onchain.tokenId, doc])));
  return new Map([...titles].filter(([id, title]) => title !== unnamedArtwork(id)));
}

/**
 * Keeps an alert for each offer that has none, and ends (read) those of offers no longer open on objkt: accepted,
 * cancelled. One that only stopped being shown (its maker's oXTZ gone for now) keeps its own. Never fails what it follows.
 */
export async function keepMarketOfferAlerts(db: Db, read: MarketRead, now: Date): Promise<void> {
  try {
    const kept = new Set((await alertRecords(db).find({ key: { $in: read.open.map(recordKey) } }).toArray()).map((doc) => doc.key));
    for (const entry of await marketOfferMessages(db, read, (id) => !kept.has(recordKey(id)))) await keepContractAlert(db, entry, entry.severity, now);

    const open = new Set(read.open.map(recordKey));
    const waiting = await alertRecords(db).find({ source: "contracts", state: { $ne: "closed" }, normalAt: null }).toArray();
    for (const { key } of waiting) if (key.startsWith(`contracts:${KEY}`) && !open.has(key)) await clearAlert(db, key, now, { read: true });
  } catch (error) {
    console.error(`[alerts] objkt's offers not checked: ${error instanceof Error ? error.message : String(error)}`);
  }
}
