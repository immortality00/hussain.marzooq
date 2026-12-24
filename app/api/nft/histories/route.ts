import { readPublicHistories } from "@/lib/server/nft-histories";

// The kept histories of the artworks on the NFT page, which it loads after itself so a window shows its history as it
// opens and reads the chain behind it. Built once and served from Netlify's cache like a static file (no function, no
// rate limit), again when one changes (revalidateNftHistory). No withRouteErrors: a failed rebuild must throw so the
// cache keeps the last good answer, not a cached 503.
export const dynamic = "force-static";
export const revalidate = 86400;

export async function GET() {
  return Response.json({ histories: await readPublicHistories() });
}
