import { noStoreJson } from "@/app/api/_lib/common";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { isWalletAddress } from "@/lib/nft/tezos-contracts";
import { getDb } from "@/lib/server/db";
import { walletCopies } from "@/lib/server/nft-wallet-copies";
import { nftGate, refuse, upstreamError } from "../_lib/nft-route";

export const dynamic = "force-dynamic";

/** The copies of this collection the connected wallet holds (Collections → Copies in this wallet), read from TzKT. */
async function handleGet(req: Request) {
  const gate = await nftGate("nft-wallet-copies", 200, { needsMinting: false });
  if (gate) return gate;
  const wallet = new URL(req.url).searchParams.get("wallet") ?? "";
  if (!isWalletAddress(wallet)) return refuse(400, "Invalid wallet address.");
  try {
    return noStoreJson({ ok: true, copies: await walletCopies(await getDb(), wallet) });
  } catch (error) {
    return upstreamError(error);
  }
}

export const GET = withRouteErrors(handleGet);
