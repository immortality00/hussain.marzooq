import { noStoreJson } from "@/app/api/_lib/common";
import { readJsonObject } from "@/app/api/_lib/json-body";
import { revalidateMediaSurfaces } from "@/app/api/_lib/revalidate";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { hexToText } from "@/lib/nft/ipfs-cid";
import { savedAdminMedia } from "@/lib/server/admin-media";
import { getDb } from "@/lib/server/db";
import { findHistoryCall } from "@/lib/server/nft-chain";
import { OPERATION_HASH } from "@/lib/server/nft-draft-chain";
import { nftGate, refuse, routeId, upstreamError } from "../../../_lib/nft-route";
import { findMintedItem } from "../../_lib/minted-item";

export const dynamic = "force-dynamic";

/**
 * Keeps a history record the site sent: final, from the collection's admin, for this token. The site
 * shows only the records it wrote itself (a stolen admin key could add others, which are never shown).
 */
async function handlePost(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await nftGate("nft-history", 120, { needsMinting: false });
  if (gate) return gate;
  const id = await routeId(ctx);
  if (!id) return refuse(400, "Invalid id");
  const body = await readJsonObject(req, 1024);
  const hash = typeof body?.operationHash === "string" ? body.operationHash : "";
  if (!OPERATION_HASH.test(hash)) return refuse(400, "Send the operation's hash.");

  const db = await getDb();
  const minted = await findMintedItem(db, id);
  if (!minted) return refuse(404, "This artwork isn't registered from this site.");

  let found;
  try {
    found = await findHistoryCall(hash, minted.tokenId);
  } catch (error) {
    return upstreamError(error);
  }
  if (found === "waiting") return noStoreJson({ ok: true, state: "pending" });
  if (found === "failed") return refuse(409, "The chain refused the history record.");
  if (found === "foreign") return refuse(409, "That operation isn't this artwork's history record.");

  const text = hexToText(found.text);
  if (!text) return refuse(409, "The history record's text can't be read.");
  const uri = found.uri ? hexToText(found.uri) : null;
  await db.collection("media").updateOne(
    { _id: minted.doc._id, "nft.history.operationHash": { $ne: hash } },
    { $push: { "nft.history": { text, uri, operationHash: hash, addedAt: new Date().toISOString() } } as never }
  );
  revalidateMediaSurfaces();

  const doc = (await db.collection("media").findOne({ _id: minted.doc._id })) ?? minted.doc;
  return noStoreJson({ ok: true, state: "saved", ...(await savedAdminMedia(db, doc)) });
}

export const POST = withRouteErrors(handlePost);
