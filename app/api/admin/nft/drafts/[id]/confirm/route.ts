import { noStoreJson } from "@/app/api/_lib/common";
import { readJsonObject } from "@/app/api/_lib/json-body";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { getDb } from "@/lib/server/db";
import { confirmDraft, OPERATION_HASH } from "@/lib/server/nft-draft-chain";
import { findDraft } from "@/lib/server/nft-drafts";
import { nftGate, refuse, routeId, upstreamError } from "../../../_lib/nft-route";

export const dynamic = "force-dynamic";

/**
 * One look at the chain for a draft's registration (the page asks every few seconds): pending, refused,
 * or final and holding exactly what the draft built. The operation hash is the wallet's, a hint only:
 * the registration is found by its metadata link, which no other artwork can have.
 */
async function handlePost(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await nftGate("nft-confirm", 600);
  if (gate) return gate;
  const id = await routeId(ctx);
  if (!id) return refuse(400, "Invalid id");

  const body = (await readJsonObject(req, 1024)) ?? {};
  const hash = typeof body.operationHash === "string" && OPERATION_HASH.test(body.operationHash) ? body.operationHash : null;

  const db = await getDb();
  const draft = await findDraft(db, id);
  if (!draft) return refuse(404, "This mint was not found.");

  try {
    const result = await confirmDraft(db, draft, hash);
    if (result.state === "registered" || result.state === "saved") {
      return noStoreJson({ ok: true, state: result.state, tokenId: result.draft.onchain?.tokenId ?? null });
    }
    if (result.state === "pending") {
      return noStoreJson({ ok: true, state: "pending", level: result.level ?? null, head: result.head ?? null });
    }
    return noStoreJson({ ok: false, state: result.state, error: result.error }, { status: 409 });
  } catch (error) {
    return upstreamError(error);
  }
}

export const POST = withRouteErrors(handlePost);
