import { describe, expect, test } from "vitest";
import { tokenKeepsNote } from "@/app/admin/(protected)/media/lib/mint/token-keeps";
import type { MediaItem } from "@/app/admin/(protected)/media/lib/types";

const NOTE = " Its token keeps the words it was minted with.";
const minted = {
  title: "Happy New Year",
  description: "Just a small interactive NFT",
  tags: ["nft"],
  year: 2027,
  location: "Dubai, AE",
  event: null,
  people: ["Sara"],
  nft: { onchain: { tokenId: 0 } },
  mint: { showPeople: false },
} as unknown as MediaItem;
const after = (over: Partial<MediaItem>) => ({ ...minted, ...over });

describe("tokenKeepsNote", () => {
  test.each([
    ["title", { title: "Happy New Year 2027" }],
    ["description", { description: "Fireworks" }],
    ["tags", { tags: ["nft", "interactive-nft"] }],
    ["year", { year: 2026 }],
    ["location", { location: null }],
    ["event", { event: "New Year's Eve" }],
  ] as [string, Partial<MediaItem>][])("a minted artwork's %s changed on the site: its token can't follow", (_name, over) => {
    expect(tokenKeepsNote(minted, after(over))).toBe(NOTE);
  });

  test("says nothing when no word the token carries changed, or the item has no token", () => {
    expect(tokenKeepsNote(minted, after({}))).toBe("");
    expect(tokenKeepsNote(minted, after({ isPublic: false, appearances: [] }))).toBe("");
    // An empty field is the same whether the server sends null or leaves it out.
    expect(tokenKeepsNote({ ...minted, event: undefined }, after({ event: null }))).toBe("");
    expect(tokenKeepsNote({ ...minted, nft: null }, after({ title: "Other", nft: null }))).toBe("");
    expect(tokenKeepsNote(null, after({ title: "Other" }))).toBe("");
  });

  test("people count only when their names are on the token", () => {
    expect(tokenKeepsNote(minted, after({ people: [] }))).toBe("");
    const named = { mint: { showPeople: true } } as unknown as Partial<MediaItem>;
    expect(tokenKeepsNote({ ...minted, ...named }, after({ ...named, people: [] }))).toBe(NOTE);
  });
});
