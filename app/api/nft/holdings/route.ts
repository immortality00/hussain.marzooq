import { noStoreJson } from "@/app/api/_lib/common";
import { readJsonObject } from "@/app/api/_lib/json-body";
import { getClientAddress } from "@/app/api/_lib/public-form-security";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { fromAnotherSite } from "@/lib/auth/same-site";
import { isWalletAddress } from "@/lib/nft/tezos-contracts";
import { walletHoldings } from "@/lib/server/nft-activity";
import { consumeFixedWindowRateLimit } from "@/lib/server/request-guards";

export const dynamic = "force-dynamic";

// The NFT page asks here which of the artworks minted on hussain.art a connected wallet holds, to label them
// "You own …", and how many of each it has bought on the sale contract, for its limit per wallet. The address is
// public on the chain; it comes in the body (never the address bar) and nothing keeps it. Same-site, limited per
// visitor and for the whole site.

const WINDOW_MS = 10 * 60_000;
const PER_VISITOR = 60;
const SITE_WIDE = 600;

const refuse = (status: number, error: string) => noStoreJson({ ok: false, error }, { status });

async function handlePost(req: Request) {
  if (fromAnotherSite(req)) return refuse(403, "Not allowed.");
  const body = await readJsonObject(req, 1024);
  if (!body) return refuse(400, "Send a JSON object.");
  const wallet = body.wallet;
  if (typeof wallet !== "string" || !isWalletAddress(wallet)) return refuse(400, "Invalid wallet address.");

  const visitor = await consumeFixedWindowRateLimit({ bucket: "nft-holdings", key: getClientAddress(req), limit: PER_VISITOR, windowMs: WINDOW_MS });
  if (visitor.limited) return refuse(429, "Too many requests. Try again in a few minutes.");
  const site = await consumeFixedWindowRateLimit({ bucket: "nft-holdings-site", key: "all", limit: SITE_WIDE, windowMs: WINDOW_MS });
  if (site.limited) return refuse(429, "Too many requests. Try again in a few minutes.");

  try {
    const { owned, bought } = await walletHoldings(wallet);
    return noStoreJson({ ok: true, owned, bought });
  } catch (error) {
    if (error instanceof Error && /TzKT/.test(error.message)) {
      console.error("[nft-holdings] TzKT", error.message);
      return refuse(502, "The chain can't be read right now. Try again shortly.");
    }
    throw error;
  }
}

export const POST = withRouteErrors(handlePost);
