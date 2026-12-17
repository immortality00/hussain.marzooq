import { noStoreJson } from "@/app/api/_lib/common";
import { readJsonObject } from "@/app/api/_lib/json-body";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { OPERATION_HASH } from "@/lib/server/nft-draft-chain";
import { tzktOperationStatus } from "@/lib/server/tzkt";
import { nftGate, refuse, upstreamError } from "../_lib/nft-route";

export const dynamic = "force-dynamic";

/**
 * Whether an operation the admin's wallet sent is on the chain yet, as TzKT has indexed it: pending, applied or
 * refused. The admin's chain actions follow it every few seconds (followAdminOperation) instead of scanning blocks
 * over the node. Wherever minting is open or not: votes and pauses are signed on hussain.art too.
 */
async function handlePost(req: Request) {
  const gate = await nftGate("nft-operation", 600, { needsMinting: false });
  if (gate) return gate;
  const body = await readJsonObject(req, 1024);
  const hash = typeof body?.hash === "string" && OPERATION_HASH.test(body.hash) ? body.hash : null;
  if (!hash) return refuse(400, "Invalid operation hash");
  try {
    return noStoreJson({ ok: true, ...(await tzktOperationStatus(hash)) });
  } catch (error) {
    return upstreamError(error);
  }
}

export const POST = withRouteErrors(handlePost);
