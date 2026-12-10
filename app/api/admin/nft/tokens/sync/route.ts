import { revalidatePublicTree } from "@/app/api/_lib/revalidate";
import { noStoreJson } from "@/app/api/_lib/common";
import { readJsonObject } from "@/app/api/_lib/json-body";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { getDb } from "@/lib/server/db";
import { syncMintedTokens } from "@/lib/server/nft-sync";
import { nftGate, upstreamError } from "../../_lib/nft-route";

export const dynamic = "force-dynamic";

/**
 * Re-reads every artwork minted here from the chain and refreshes the NFT page and every artwork's own page when anything shown changed:
 * after all sales are paused or resumed, which touches every listing at once. `salesPaused` is the state just
 * sent; the read waits for TzKT to show it.
 */
async function handlePost(req: Request) {
  const gate = await nftGate("nft-sync", 60, { needsMinting: false });
  if (gate) return gate;
  const body = await readJsonObject(req, 1024);
  const expectSalesPaused = typeof body?.salesPaused === "boolean" ? body.salesPaused : undefined;
  try {
    const result = await syncMintedTokens(await getDb(), { expectSalesPaused });
    if (result.changed) revalidatePublicTree("/nft");
    return noStoreJson({ ok: true, ...result });
  } catch (error) {
    return upstreamError(error);
  }
}

export const POST = withRouteErrors(handlePost);
