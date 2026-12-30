import { revalidatePath, revalidateTag } from "next/cache";
import { NFT_HISTORY_TAG } from "@/lib/nft/history-cache";
import { TRANSITION_IMAGES_TAG } from "@/lib/transition-images";

const PUBLIC_ROUTE_GROUP = "/(site)";

// What belongs to a page but sits outside the group: an interactive artwork alone on the screen, and its bare page.
const OUTSIDE_THE_GROUP: Record<string, string[]> = { "/nft": ["/(play)/nft", "/play"] };

function publicRoutePath(path: string) {
  return path === "/" ? "/" : `${PUBLIC_ROUTE_GROUP}${path}`;
}

export function revalidatePublicTree(path: string) {
  revalidatePath(publicRoutePath(path), "layout");
  for (const other of OUTSIDE_THE_GROUP[path] ?? []) revalidatePath(other, "layout");
}

export function revalidatePublicPattern(pattern: string) {
  revalidatePath(publicRoutePath(pattern), "page");
}

// Every public page carries the page-transition photos (a cached random pick in
// the (site) layout), so any change to which photos are public, or to their
// files, drops that pick and refreshes every page — which also covers the
// discipline, tag, people and home pages that show the media itself.
// expire: 0 makes the next request pick again rather than be served the old pick
// while it does, so a hidden or deleted photo never shows as an empty cell.
export function revalidateMediaSurfaces() {
  revalidateTag(TRANSITION_IMAGES_TAG, { expire: 0 });
  revalidateSitePages();
}

export function revalidateSitePages() {
  revalidatePath("/", "layout");
}

// The homepage, and every exhibition city's page, which is the homepage with that
// city's window open: a change to what the homepage shows reaches both at once.
export function revalidateHomePages() {
  revalidatePath("/");
  revalidatePublicPattern("/exhibition/[location]");
}

// The histories the NFT page loads after itself (GET /api/nft/histories): read again on the next visit.
export function revalidateNftHistory() {
  revalidateTag(NFT_HISTORY_TAG, { expire: 0 });
}
