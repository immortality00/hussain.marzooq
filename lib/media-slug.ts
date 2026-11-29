// A work's name in its address (DL1): its title in lowercase, accents dropped, anything else a
// dash. Works and tags share one list of names under /photography and /videography, so the
// server picks a free one (lib/server/media-names.ts). Runtime-agnostic: the deploy function
// bundles it, so relative imports only.

export const WORK_NAME_MAX = 80;

/** Names no work or tag can take: `/videography/videos` is a page of its own. */
export const RESERVED_NAMES = ["videos"] as const;

/** What a work is, for a title that leaves nothing to name it by. */
export type WorkKind = "photo" | "film" | "artwork";

export function workKindOf(doc: Record<string, unknown>): WorkKind {
  if (doc.type === "video" || doc.type === "embed") return "film";
  const categories = Array.isArray(doc.categories) ? doc.categories : [];
  return categories.includes("photography") || !categories.includes("nft") ? "photo" : "artwork";
}

function cutAtDash(name: string, max: number): string {
  if (name.length <= max) return name;
  const cut = name.slice(0, max);
  const lastDash = cut.lastIndexOf("-");
  return (lastDash > max / 2 ? cut.slice(0, lastDash) : cut).replace(/-+$/, "");
}

/** Text as a name in an address: "Adrián & Liss — Show" → "adrian-liss-show"; empty when nothing is left. */
export function nameFrom(text: string): string {
  const name = text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cutAtDash(name, WORK_NAME_MAX);
}

/** The plain name a title gives a work, or what the work is when the title leaves nothing. */
export function workNameBase(title: string, kind: WorkKind): string {
  return nameFrom(title) || kind;
}

/** The nth name a title can take: the plain one, then "-2", "-3"… */
export function numberedName(base: string, n: number): string {
  return n <= 1 ? base : `${base}-${n}`;
}

/** Whether a work's name already comes from this title (plain or numbered), so a save keeps it. */
export function nameFitsTitle(name: string, title: string, kind: WorkKind): boolean {
  const base = workNameBase(title, kind);
  if (name === base) return true;
  const suffix = name.startsWith(`${base}-`) ? name.slice(base.length + 1) : "";
  return /^[1-9][0-9]*$/.test(suffix) && Number(suffix) >= 2;
}

export function isReservedName(name: string): boolean {
  return (RESERVED_NAMES as readonly string[]).includes(name);
}

/** A name as it may appear in an address: what the server makes, or a work's id. */
export function isWorkNameParam(param: string): boolean {
  return param.length <= 100 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(param);
}

export function isObjectIdHex(param: string): boolean {
  return /^[0-9a-f]{24}$/.test(param);
}
