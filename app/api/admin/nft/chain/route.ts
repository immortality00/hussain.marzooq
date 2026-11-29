import { noStoreJson } from "@/app/api/_lib/common";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { readContractsState } from "@/lib/server/nft-contracts-state";
import { nftGate, upstreamError } from "../_lib/nft-route";

export const dynamic = "force-dynamic";

/** The three contracts as the chain holds them now: who controls each, minters, paused, votes. */
async function handleGet() {
  const gate = await nftGate("nft-chain", 120, { needsMinting: false });
  if (gate) return gate;
  try {
    return noStoreJson({ ok: true, contracts: await readContractsState() });
  } catch (error) {
    return upstreamError(error);
  }
}

export const GET = withRouteErrors(handleGet);
