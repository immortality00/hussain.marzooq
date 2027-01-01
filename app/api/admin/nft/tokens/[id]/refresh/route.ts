import { noStoreJson } from "@/app/api/_lib/common";
import { readJsonObject } from "@/app/api/_lib/json-body";
import { revalidateMediaSurfaces } from "@/app/api/_lib/revalidate";
import { readKeyAlerts } from "@/app/api/_lib/alert-reads";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { offerRecordKey } from "@/lib/server/alerts/offers";
import { savedAdminMedia } from "@/lib/server/admin-media";
import { getDb } from "@/lib/server/db";
import { OPERATION_HASH } from "@/lib/server/nft-draft-chain";
import { keepTokenState, keepTokenWords, waitForIndexed } from "@/lib/server/nft-sync";
import { scheduleContractCheck } from "@/lib/server/watch/soon";
import { nftGate, refuse, routeId, upstreamError } from "../../../_lib/nft-route";
import { findMintedItem } from "../../_lib/minted-item";

export const dynamic = "force-dynamic";

/**
 * Reads a minted artwork's token from the chain and keeps the site's copy of it (status, price, copies
 * left) in step. The chain is the truth; the stored fields only let lists and pages show it without
 * asking the chain each time. `updatedAt` is left alone: an open editor must not be told it changed.
 * After an action, the body carries its operation's hash: the read waits until TzKT shows it, or the
 * site would keep the state from before the action. `offers`: those that action answered, whose alerts are then read.
 */
async function handlePost(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await nftGate("nft-token", 300, { needsMinting: false });
  if (gate) return gate;
  const id = await routeId(ctx);
  if (!id) return refuse(400, "Invalid id");

  const db = await getDb();
  const minted = await findMintedItem(db, id);
  if (!minted) return refuse(404, "This artwork wasn't minted on this site.");

  const body = await readJsonObject(req, 1024);
  const hash = typeof body?.hash === "string" && OPERATION_HASH.test(body.hash) ? body.hash : null;

  const answered = (Array.isArray(body?.offers) ? body.offers : []).filter((offer): offer is number => Number.isSafeInteger(offer) && (offer as number) >= 0);
  if (answered.length) await readKeyAlerts(req, db, answered.slice(0, 50).map(offerRecordKey));

  let chain;
  try {
    if (hash && (await waitForIndexed(hash))) scheduleContractCheck(hash);
    const [kept] = await Promise.all([keepTokenState(db, minted.doc, minted.tokenId), keepTokenWords(db, minted.doc, minted.tokenId)]);
    chain = kept.chain;
    if (kept.changed) revalidateMediaSurfaces();
  } catch (error) {
    return upstreamError(error);
  }

  const doc = (await db.collection("media").findOne({ _id: minted.doc._id })) ?? minted.doc;
  return noStoreJson({ ok: true, chain, ...(await savedAdminMedia(db, doc)) });
}

export const POST = withRouteErrors(handlePost);
