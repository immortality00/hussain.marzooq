import type { MediaItem } from "../types";

// A token's words are final. Saving a minted artwork changes them on the site alone, so the message says so when a word
// the token carries too was changed; "Media updated." by itself would read as if marketplaces followed.

const WORDS = ["title", "description", "tags", "year", "location", "event"] as const;
type Worded = Partial<Pick<MediaItem, (typeof WORDS)[number] | "people" | "nft" | "mint">>;

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** What to add to a save's message: empty unless a minted artwork's own words changed. */
export function tokenKeepsNote(before: Worded | null, after: Worded): string {
  if (!before || !after.nft?.onchain) return "";
  const changed = WORDS.some((word) => !same(before[word], after[word])) || (after.mint?.showPeople === true && !same(before.people, after.people));
  return changed ? " Its token keeps the words it was minted with." : "";
}
