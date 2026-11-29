import { mutezToTez, tezToMutez } from "./mint-fields";

// A typed price against the collection's limits, said beside the field: below the lowest price the contract
// accepts it is refused; below the Minimum price it is allowed, after two questions and Face ID or the password.

export type PriceNote = { tone: "error" | "warning"; text: string };

export type PriceLimits = {
  /** The lowest the contract accepts (the absolute minimum, or an artwork's own floor); null = none known. */
  lowestMutez: number | null;
  /** What the lowest is called: "absolute minimum", "commercial rights minimum". */
  lowestName: string;
  /** Below this the site asks first; null = no such limit (a free artwork, a commercial price). */
  minimumMutez?: number | null;
};

export function priceNote(text: string, limits: PriceLimits): PriceNote | null {
  const typed = text.trim();
  if (!typed) return null;
  const mutez = tezToMutez(typed);
  if (mutez === null) return { tone: "error", text: "Use a number in tez, up to six decimals." };
  if (limits.lowestMutez !== null && mutez < limits.lowestMutez) {
    return { tone: "error", text: `Not allowed: below the ${limits.lowestName} of ${mutezToTez(limits.lowestMutez)} tez.` };
  }
  if (limits.minimumMutez != null && mutez < limits.minimumMutez) {
    return { tone: "warning", text: `Below the minimum price of ${mutezToTez(limits.minimumMutez)} tez.` };
  }
  return null;
}
