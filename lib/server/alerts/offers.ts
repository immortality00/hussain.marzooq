import type { Db, Document, Filter } from "mongodb";
import { adminNftHref } from "@/lib/admin-links";
import type { OpenOffer } from "@/lib/nft/offers";
import { TEZOS_CONTRACTS, shortWallet } from "@/lib/nft/tezos-contracts";
import { artworkName, offerAlertKey, offerAlertText } from "@/lib/nft/watch-alerts";
import { libraryTitle, namesOutsideLibrary } from "../nft-names";
import { tzktAllOffers } from "../tzkt";
import { alertRecords, clearAlert, raiseAlert, type AlertInput } from "./records";

// Every offer waiting for an answer has its alert (Hussain, NFT3i Gate 2: "there is an active offer .. but i didn't get
// any notification for it"). The watch raises it from the contract's event, with its push and email; this keeps it from
// the offers themselves, so none waits unseen when the watch is late, was stopped, or doesn't run (a test server). Both
// use one key, so an offer never has two.

/** The key an offer's alert is kept under (keepContractAlert adds the source). */
export const offerRecordKey = (offerId: string | number) => `contracts:${offerAlertKey(offerId)}`;
const ANY_OFFER = `contracts:${offerAlertKey("")}`;

/** `title` is null for an artwork the site doesn't have. */
export type OfferedOn = { tokenId: number; title: string | null; offers: OpenOffer[] };

function offerAlertInput({ title, tokenId }: OfferedOn, offer: OpenOffer): AlertInput {
  const words = offerAlertText({ name: artworkName(title, tokenId), amountMutez: offer.amountMutez, maker: shortWallet(offer.maker), expiry: offer.expiry });
  return {
    key: offerRecordKey(offer.id),
    severity: "warning",
    source: "contracts",
    title: words.title,
    body: words.text,
    lines: [words.text],
    links: [{ label: "Open on the Collections page", href: adminNftHref("offers") }],
  };
}

/**
 * Keeps an alert for each of these offers that has none. `complete`: they are every open offer, just read from the chain
 * at `readAt`, so an alert of an offer no longer among them (answered, withdrawn, returned) is back to normal and read —
 * unless it came in since. Never fails what it follows.
 */
export async function keepOfferAlerts(db: Db, artworks: OfferedOn[], now: Date, complete?: { readAt: Date }): Promise<void> {
  try {
    const open = new Map(artworks.flatMap((artwork) => artwork.offers.map((offer) => [offerRecordKey(offer.id), offerAlertInput(artwork, offer)] as const)));
    const kept = new Set((await alertRecords(db).find({ key: { $in: [...open.keys()] } }).toArray()).map((doc) => doc.key));
    for (const [key, input] of open) if (!kept.has(key)) await raiseAlert(db, input, now, { once: true });

    if (!complete) return;
    const waiting = await alertRecords(db).find({ source: "contracts", state: { $ne: "closed" }, normalAt: null }).toArray();
    for (const alert of waiting) {
      if (!alert.key.startsWith(ANY_OFFER) || open.has(alert.key) || alert.createdAt.getTime() >= complete.readAt.getTime()) continue;
      await clearAlert(db, alert.key, now, { read: true });
    }
  } catch (error) {
    console.error(`[alerts] offers not checked: ${error instanceof Error ? error.message : String(error)}`);
  }
}

type TitledToken = { title?: unknown; nft: { onchain: { tokenId: number }; chain?: { facts?: { offers?: OpenOffer[] } } } };

/** The artworks with a name each: the library's, else what else knows it (lib/server/nft-names.ts). */
async function named(db: Db, artworks: OfferedOn[]): Promise<OfferedOn[]> {
  const names = await namesOutsideLibrary(db, artworks.filter(({ title }) => !title).map(({ tokenId }) => tokenId));
  return artworks.map((artwork) => ({ ...artwork, title: artwork.title ?? names.get(artwork.tokenId) ?? null }));
}

const mintedWith = (db: Db, filter: Filter<Document>) =>
  db
    .collection("media")
    .find({ "nft.onchain.contract": TEZOS_CONTRACTS.collection, ...filter })
    .project<TitledToken>({ title: 1, "nft.onchain.tokenId": 1, "nft.chain.facts.offers": 1 })
    .toArray();

/** The offers kept with the artworks minted here, for the admin's data check. */
export async function storedOffersOn(db: Db): Promise<OfferedOn[]> {
  const docs = await mintedWith(db, { "nft.chain.facts.offers.0": { $exists: true } });
  return named(db, docs.map((doc) => ({ tokenId: doc.nft.onchain.tokenId, title: libraryTitle(doc), offers: doc.nft.chain?.facts?.offers ?? [] })));
}

/** Every open offer, read from the chain in one request, for the background sync. */
export async function chainOffersOn(db: Db): Promise<OfferedOn[]> {
  const all = await tzktAllOffers();
  if (!all.size) return [];
  const docs = await mintedWith(db, { "nft.onchain.tokenId": { $in: [...all.keys()] } });
  const byToken = new Map(docs.map((doc) => [doc.nft.onchain.tokenId, doc]));
  return named(db, [...all].map(([tokenId, offers]) => ({ tokenId, title: libraryTitle(byToken.get(tokenId)), offers })));
}
