import { DISCIPLINE_HREF, disciplineForCategory, type DisciplineSlug } from "@/lib/disciplines";
import { isValidTagSlug } from "@/lib/server/media-tags";

/** The disciplines whose tags have pages of their own, so a service's gallery button can open one. */
export const WORK_PAGE_DISCIPLINES = ["photography", "videography"] as const;
export type WorkPageDiscipline = (typeof WORK_PAGE_DISCIPLINES)[number];

/** Which media each discipline's tag pages show (the same split as the pages themselves). */
export const WORK_PAGE_MEDIA: Record<WorkPageDiscipline, "image" | "video"> = {
  photography: "image",
  videography: "video",
};

export type WorkLink = { href: string; label: string };

const WORK_LINK_LABEL: Record<DisciplineSlug, string> = {
  photography: "See photos",
  videography: "See videos",
  dancing: "See dancing",
  nft: "See NFTs",
  "web-development": "See web work",
};

/** The gallery button a service shows by default: its category's main page. */
export function workLinkForCategory(categorySlug: string): WorkLink {
  const slug = disciplineForCategory(categorySlug);
  if (!slug) return { href: "/photography", label: "See my work" };
  return { href: DISCIPLINE_HREF[slug], label: WORK_LINK_LABEL[slug] };
}

/** The default destination as the editor names it ("photography"). */
export function defaultWorkPage(categorySlug: string) {
  return workLinkForCategory(categorySlug).href.slice(1);
}

function isWorkPageDiscipline(value: string | undefined): value is WorkPageDiscipline {
  return (WORK_PAGE_DISCIPLINES as readonly (string | undefined)[]).includes(value);
}

/** A chosen destination is stored as "<discipline>/<tag slug>"; "" means the default page. */
export function parseWorkPage(value: unknown): { discipline: WorkPageDiscipline; tag: string } | null {
  if (typeof value !== "string" || value.length > 100) return null;
  const [discipline, tag, ...rest] = value.split("/");
  if (rest.length > 0 || !tag || !isWorkPageDiscipline(discipline) || !isValidTagSlug(tag)) return null;
  return { discipline, tag };
}

export function workPageOf(discipline: WorkPageDiscipline, tag: string) {
  return `${discipline}/${tag}`;
}

/** Every stored value that points at a tag, whichever discipline it was chosen under. */
export function workPagesOfTag(tag: string) {
  return WORK_PAGE_DISCIPLINES.map((discipline) => workPageOf(discipline, tag));
}

/**
 * The service page's gallery button. The chosen tag page while it shows work and its discipline page is on;
 * otherwise the category's main page while that page is on; otherwise no button.
 */
export function pickWorkLink({
  category,
  workPage,
  activePages,
  tagPages,
}: {
  category: string;
  workPage: string;
  activePages: ReadonlySet<string>;
  /** The tag pages that show work right now, as "<discipline>/<tag slug>". */
  tagPages: ReadonlySet<string>;
}): WorkLink | null {
  const chosen = parseWorkPage(workPage);
  if (chosen && activePages.has(chosen.discipline) && tagPages.has(workPageOf(chosen.discipline, chosen.tag))) {
    return { href: `/${chosen.discipline}/${chosen.tag}`, label: WORK_LINK_LABEL[chosen.discipline] };
  }
  const fallback = workLinkForCategory(category);
  return activePages.has(fallback.href.slice(1)) ? fallback : null;
}
