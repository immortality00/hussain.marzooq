import { readKeyAlerts } from "@/app/api/_lib/alert-reads";
import { noStoreJson } from "@/app/api/_lib/common";
import { readJsonObject } from "@/app/api/_lib/json-body";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { getDb } from "@/lib/server/db";
import { discardDraft } from "@/lib/server/nft-draft-finish";
import { findDraft } from "@/lib/server/nft-drafts";
import { nftGate, refuse, routeId, upstreamError } from "../../../_lib/nft-route";

export const dynamic = "force-dynamic";

/** Deletes a mint that never reached the chain, with its pinned files and site copy. */
async function handlePost(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await nftGate("nft-discard", 60, { needsMinting: false });
  if (gate) return gate;
  const id = await routeId(ctx);
  if (!id) return refuse(400, "Invalid id");
  const body = (await readJsonObject(req, 1024)) ?? {};

  const db = await getDb();
  const draft = await findDraft(db, id);
  if (!draft) return noStoreJson({ ok: true });

  try {
    const result = await discardDraft(db, draft, body.notSent === true);
    if (result.ok) await readKeyAlerts(req, db, [`mint:${id}`]);
    return result.ok ? noStoreJson({ ok: true }) : refuse(result.status, result.error);
  } catch (error) {
    return upstreamError(error);
  }
}

export const POST = withRouteErrors(handlePost);
