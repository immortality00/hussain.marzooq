import { collectionReady, type CollectionSettings } from "@/lib/nft/collection-settings";
import { FREE_MUTEZ, mutezToTez, tezToMutez, type MintEdition } from "@/lib/nft/mint-fields";
import { belowMinimumPrice, editionFromInput, listingFor, type Listing } from "@/lib/nft/registration";

// What Save will do for an artwork minted here, checked before anything is uploaded: the edition, the
// listing (if a price was given) and the commercial price (if one was given).

export type MintForm = {
  file: File | null;
  editionType: string;
  total: string;
  /** datetime-local, in the browser's time zone. */
  until: string;
  free: boolean;
  price: string;
  maxPerWallet: string;
  commercial: boolean;
  commercialPrice: string;
};

export type MintPlan = {
  file: File;
  edition: MintEdition;
  listing: Listing | null;
  commercialPriceMutez: number | null;
  belowMinimum: boolean;
};

// A minute back, so the listing has started by the chain's own clock however the browser's is set.
const START_LEEWAY_MS = 60_000;

export function planMint(form: MintForm, settings: CollectionSettings, now: Date): { ok: true; plan: MintPlan } | { ok: false; error: string } {
  if (!collectionReady(settings)) return { ok: false, error: "Set the collection's prices on the Collections page first." };
  if (!form.file) return { ok: false, error: "Choose the artwork's original file." };

  const until = form.until ? new Date(form.until) : null;
  const edition = editionFromInput(
    { type: form.editionType, total: Number(form.total), until: until && !Number.isNaN(until.getTime()) ? until.toISOString() : "" },
    now
  );
  if (!edition.ok) return edition;
  const singleCopy = edition.value.type === "1/1";

  let listing: Listing | null = null;
  if (form.free || form.price.trim()) {
    const priceMutez = form.free ? FREE_MUTEZ : tezToMutez(form.price);
    const listed = listingFor(
      { priceMutez, start: new Date(now.getTime() - START_LEEWAY_MS), end: null, maxPerWallet: Number(form.maxPerWallet) },
      { floorMutez: form.free ? FREE_MUTEZ : settings.absoluteMinimumMutez, singleCopy }
    );
    if (!listed.ok) return listed;
    listing = listed.value;
  }

  let commercialPriceMutez: number | null = null;
  if (form.commercial) {
    if (!singleCopy) return { ok: false, error: "Commercial rights are for single-copy artworks only." };
    if (form.commercialPrice.trim()) {
      commercialPriceMutez = tezToMutez(form.commercialPrice);
      if (commercialPriceMutez === null) return { ok: false, error: "Commercial price: use a number in tez, up to six decimals." };
      if (commercialPriceMutez < settings.commercialMinimumMutez) {
        return {
          ok: false,
          error: `Commercial price not allowed: below the commercial rights minimum of ${mutezToTez(settings.commercialMinimumMutez)} tez.`,
        };
      }
    }
  }

  return {
    ok: true,
    plan: {
      file: form.file,
      edition: edition.value,
      listing,
      commercialPriceMutez,
      belowMinimum: listing !== null && belowMinimumPrice(listing.priceMutez, settings, form.free),
    },
  };
}
