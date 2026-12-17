import { countOf } from "@/lib/plural";

// The extra warning before copies are burned (Hussain, NFT3f Gate 1: "an extra warning for burning so collectors
// will pay attention"): what is lost, then the word to type before the wallet opens. Shared by the NFT window and
// the admin's Copies in this wallet.

/** The word typed to burn (any case). */
export const BURN_WORD = "BURN";

export const burnTyped = (value: string) => value.trim().toUpperCase() === BURN_WORD;

export type BurnSubject = {
  amount: number;
  /** A 1/1: its only copy. */
  single: boolean;
  /** The copy carries the commercial rights mark. */
  commercial: boolean;
};

export function burnWarnings({ amount, single, commercial }: BurnSubject): string[] {
  const lines = [
    single
      ? "This destroys the only copy for good. It can't be undone."
      : `This destroys ${countOf(amount, "copy", "copies")} for good. It can't be undone.`,
  ];
  if (!single) lines.push("The edition won't reopen: burned copies still count as collected.");
  if (commercial) lines.push("The commercial rights are lost with it.");
  return lines;
}
