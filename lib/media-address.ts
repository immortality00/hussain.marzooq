// Where a work lives and its address (DL1). A photo is on Photography, a film (an uploaded video
// or a video link) on Videography, an NFT on the NFT page — the same rules their listings use.
// A photo also sold as an NFT has both addresses; a popup anywhere else (a person, the globe)
// shows the first of them. Runtime-agnostic.

export type WorkDiscipline = "photography" | "videography" | "nft";

export const WORK_DISCIPLINES: readonly WorkDiscipline[] = ["photography", "videography", "nft"];

type WorkDoc = { _id?: unknown; slug?: unknown; type?: unknown; categories?: unknown; nft?: unknown };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** An NFT the NFT page lists: its details are complete and it isn't retired. */
export function isListedNft(nft: unknown): boolean {
  if (!isRecord(nft) || typeof nft.editionType !== "string" || typeof nft.status !== "string") return false;
  return !(isRecord(nft.chain) && nft.chain.retired === true);
}

export function workDisciplines(doc: WorkDoc): WorkDiscipline[] {
  const categories = Array.isArray(doc.categories) ? doc.categories : [];
  const found: WorkDiscipline[] = [];
  if (categories.includes("photography") && doc.type === "image") found.push("photography");
  if (categories.includes("videography") && (doc.type === "video" || doc.type === "embed")) found.push("videography");
  if (categories.includes("nft") && isListedNft(doc.nft)) found.push("nft");
  return found;
}

/** A work's name in its address, or its id while it has none yet (that address forwards once it has). */
export function workNameOf(doc: WorkDoc): string {
  return typeof doc.slug === "string" && doc.slug ? doc.slug : String(doc._id);
}

export function workPath(discipline: WorkDiscipline, name: string): string {
  return `/${discipline}/${name}`;
}

/**
 * The address a popup shows for a work: its first discipline whose page is on (`active`), or null
 * when it has none — a hidden work, or one whose page is switched off. The caller decides the work
 * is public.
 */
export function workAddress(doc: WorkDoc, active: ReadonlySet<string>): string | null {
  const discipline = workDisciplines(doc).find((d) => active.has(d));
  return discipline ? workPath(discipline, workNameOf(doc)) : null;
}

/** A work's own address (DL1): a name under one of its pages, never deeper. */
export function isWorkAddress(path: string): boolean {
  return /^\/(photography|videography|nft)\/[^/]+$/.test(path);
}

/** The tab title of a work's page, the same on the server and while its popup is open. */
export function workPageTitle(title: string): string {
  return `${title.trim() || "Untitled"} — Hussain.Art`;
}
