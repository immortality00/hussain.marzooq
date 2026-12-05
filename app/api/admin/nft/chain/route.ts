import { noStoreJson } from "@/app/api/_lib/common";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { readContractsState, readWalletBalances } from "@/lib/server/nft-contracts-state";
import { nftGate, upstreamError } from "../_lib/nft-route";

export const dynamic = "force-dynamic";

/** The three contracts as the chain holds them now — who controls each, minters, paused, votes — and the tez each
 * wallet holds. */
async function handleGet() {
  const gate = await nftGate("nft-chain", 120, { needsMinting: false });
  if (gate) return gate;
  try {
    const contracts = await readContractsState();
    return noStoreJson({ ok: true, contracts, balances: await readWalletBalances(contracts) });
  } catch (error) {
    return upstreamError(error);
  }
}

export const GET = withRouteErrors(handleGet);
