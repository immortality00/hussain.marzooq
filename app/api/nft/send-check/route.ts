import { noStoreJson } from "@/app/api/_lib/common";
import { readJsonObject } from "@/app/api/_lib/json-body";
import { getClientAddress } from "@/app/api/_lib/public-form-security";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { fromAnotherSite } from "@/lib/auth/same-site";
import { isContractAddress, isWalletAddress } from "@/lib/nft/tezos-contracts";
import { checkRecipient } from "@/lib/server/nft-send-check";
import { consumeFixedWindowRateLimit } from "@/lib/server/request-guards";

export const dynamic = "force-dynamic";

// Before copies are sent (the NFT window, the admin's Copies in this wallet), the browser asks here what the chain
// says about the recipient for the sending wallet: a lookalike of an address it has sent to is refused there. Both
// addresses are public on the chain; they come in the body (never the address bar) and nothing keeps them.
// Same-site, limited per visitor and for the whole site.

const WINDOW_MS = 10 * 60_000;
const PER_VISITOR = 60;
const SITE_WIDE = 600;

const refuse = (status: number, error: string) => noStoreJson({ ok: false, error }, { status });

async function handlePost(req: Request) {
  if (fromAnotherSite(req)) return refuse(403, "Not allowed.");
  const body = await readJsonObject(req, 1024);
  if (!body) return refuse(400, "Send a JSON object.");
  const { wallet, recipient } = body;
  if (typeof wallet !== "string" || !isWalletAddress(wallet)) return refuse(400, "Invalid wallet address.");
  if (typeof recipient !== "string" || !(isWalletAddress(recipient) || isContractAddress(recipient))) {
    return refuse(400, "Invalid recipient address.");
  }

  const visitor = await consumeFixedWindowRateLimit({ bucket: "nft-send-check", key: getClientAddress(req), limit: PER_VISITOR, windowMs: WINDOW_MS });
  if (visitor.limited) return refuse(429, "Too many requests. Try again in a few minutes.");
  const site = await consumeFixedWindowRateLimit({ bucket: "nft-send-check-site", key: "all", limit: SITE_WIDE, windowMs: WINDOW_MS });
  if (site.limited) return refuse(429, "Too many requests. Try again in a few minutes.");

  try {
    return noStoreJson({ ok: true, check: await checkRecipient(wallet, recipient) });
  } catch (error) {
    if (error instanceof Error && /TzKT/.test(error.message)) {
      console.error("[nft-send-check] TzKT", error.message);
      return refuse(502, "The chain can't be read right now. Try again shortly.");
    }
    throw error;
  }
}

export const POST = withRouteErrors(handlePost);
