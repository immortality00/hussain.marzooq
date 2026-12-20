import { readTransitionImages } from "@/lib/server/public-media";

// The page transition's photos (TransitionProvider loads them after the page). Built once
// and served from Netlify's cache like a static file, so no visit runs a function for it:
// a new pick every 5 minutes, and at once after a media change (revalidateMediaSurfaces).
// No rate limit — a cached answer never reaches the server — and no withRouteErrors: a
// failed rebuild must throw so the cache keeps the last good list, not a cached 503.
export const dynamic = "force-static";
export const revalidate = 300;

export async function GET() {
  return Response.json({ images: await readTransitionImages() });
}
