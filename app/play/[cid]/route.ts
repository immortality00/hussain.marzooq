import { isFolderCid, playHeaders } from "@/lib/nft/play-address";
import { getDb } from "@/lib/server/db";
import { shownPage } from "@/lib/server/nft-pages";

// An interactive artwork's page, byte for byte as it is on IPFS, for the NFT window and its full-screen page. Only an
// artwork the site shows has one. Cached for a day; hiding or retiring the artwork refreshes it at once.

export const dynamic = "force-static";
export const revalidate = 86400;

export async function generateStaticParams() {
  return [];
}

export async function GET(_req: Request, { params }: { params: Promise<{ cid: string }> }) {
  const { cid } = await params;
  // A database that doesn't answer throws: the copy already cached stays.
  const page = isFolderCid(cid) ? await shownPage(await getDb(), cid) : null;
  if (!page) return new Response("Not found", { status: 404, headers: { ...playHeaders(), "Content-Type": "text/plain; charset=utf-8" } });
  // The address is made from the page: a browser that has it never needs to ask again that day, and she starts at once.
  return new Response(page as Uint8Array<ArrayBuffer>, { headers: { ...playHeaders(), "Cache-Control": "public, max-age=86400" } });
}
