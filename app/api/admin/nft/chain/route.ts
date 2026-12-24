import { after } from "next/server";
import { noStoreJson } from "@/app/api/_lib/common";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { getDb } from "@/lib/server/db";
import { readContractsState, readWalletBalances } from "@/lib/server/nft-contracts-state";
import { keepContracts } from "@/lib/server/nft-kept";
import { nftGate, upstreamError } from "../_lib/nft-route";

export const dynamic = "force-dynamic";

/** The contracts as the chain holds them now — who controls each, minters, paused, votes — and the tez each wallet
 * holds; kept, so the page shows them at once next time. */
async function handleGet() {
  const gate = await nftGate("nft-chain", 120, { needsMinting: false });
  if (gate) return gate;
  try {
    const contracts = await readContractsState();
    const balances = await readWalletBalances(contracts);
    after(async () => keepContracts(await getDb(), { contracts, balances }));
    return noStoreJson({ ok: true, contracts, balances });
  } catch (error) {
    return upstreamError(error);
  }
}

export const GET = withRouteErrors(handleGet);
