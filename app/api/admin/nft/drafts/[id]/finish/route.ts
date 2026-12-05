import { ObjectId } from "mongodb";
import { readKeyAlerts } from "@/app/api/_lib/alert-reads";
import { noStoreJson } from "@/app/api/_lib/common";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { savedAdminMedia } from "@/lib/server/admin-media";
import { getDb } from "@/lib/server/db";
import { finishDraft } from "@/lib/server/nft-draft-finish";
import { findDraft } from "@/lib/server/nft-drafts";
import { nftGate, refuse, routeId } from "../../../_lib/nft-route";

export const dynamic = "force-dynamic";

/** Creates the media item of a registered artwork. Finishing twice returns the same item. */
async function handlePost(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await nftGate("nft-finish", 60, { needsMinting: false });
  if (gate) return gate;
  const id = await routeId(ctx);
  if (!id) return refuse(400, "Invalid id");

  const db = await getDb();
  const draft = await findDraft(db, id);
  if (!draft) return refuse(404, "This mint was not found.");

  const result = await finishDraft(db, draft);
  if (!result.ok) return refuse(result.status, result.error);
  await readKeyAlerts(req, db, [`mint:${id}`]);
  const doc = await db.collection("media").findOne({ _id: new ObjectId(result.mediaId) });
  if (!doc) return refuse(500, "The artwork was saved but could not be read back.");
  return noStoreJson({ ok: true, created: result.created, ...(await savedAdminMedia(db, doc)) });
}

export const POST = withRouteErrors(handlePost);
