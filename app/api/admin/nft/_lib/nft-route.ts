import { requireAdminOr401 } from "@/lib/auth/admin";
import { noStoreJson } from "@/app/api/_lib/common";
import { errorMessage } from "@/lib/error-message";
import { mintingOpen } from "@/lib/server/nft-collection";
import { consumeFixedWindowRateLimit } from "@/lib/server/request-guards";

// The preamble every NFT admin route shares: admin first, then minting open on this site, then the
// route's own rate limit (a runaway tab can't run up Pinata, TzKT or function calls).

export const refuse = (status: number, error: string) => noStoreJson({ ok: false, error }, { status });

export async function nftGate(
  bucket: string,
  limit: number,
  options: { needsMinting?: boolean } = {}
): Promise<Response | null> {
  const deny = await requireAdminOr401();
  if (deny) return deny;
  if (options.needsMinting !== false && !mintingOpen()) return refuse(403, "Minting isn't open on this site yet.");
  const rate = await consumeFixedWindowRateLimit({ bucket, key: "admin", limit, windowMs: 10 * 60_000 });
  if (rate.limited) return refuse(429, "Too many requests. Try again in a few minutes.");
  return null;
}

export async function routeId(ctx: { params: Promise<{ id: string }> }): Promise<string | null> {
  const { id } = await ctx.params;
  return /^[0-9a-f]{24}$/i.test(id) ? id : null;
}

/** Pinata or TzKT failing becomes a 502 carrying its reason; anything else is a real fault and is rethrown. */
export function upstreamError(error: unknown): Response {
  // A late or unreachable index says so in words; its own error (a timeout, a status) goes to the log.
  if (error instanceof Error && /TzKT (did not answer|answered \d)/.test(error.message)) {
    console.error("[admin-nft] TzKT", error.message);
    return refuse(502, "The chain index isn't answering. Try again in a moment.");
  }
  if (error instanceof Error && /Pinata|TzKT/.test(error.message)) {
    return refuse(502, errorMessage(error, "The service did not answer."));
  }
  throw error;
}
