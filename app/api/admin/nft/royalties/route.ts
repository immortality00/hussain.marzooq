import { noStoreJson } from "@/app/api/_lib/common";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { royaltiesWaiting } from "@/lib/server/nft-royalties";
import { nftGate, upstreamError } from "../_lib/nft-route";

export const dynamic = "force-dynamic";

/** The royalties waiting to be sent on, read as an artwork's step is about to be signed (lib/client/royalties-along.ts). */
async function handleGet() {
  const gate = await nftGate("nft-royalties", 300, { needsMinting: false });
  if (gate) return gate;
  try {
    return noStoreJson({ ok: true, ...(await royaltiesWaiting()) });
  } catch (error) {
    return upstreamError(error);
  }
}

export const GET = withRouteErrors(handleGet);
