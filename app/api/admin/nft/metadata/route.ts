import { noStoreJson } from "@/app/api/_lib/common";
import { readJsonObject } from "@/app/api/_lib/json-body";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { mutezToTez } from "@/lib/nft/mint-fields";
import { getDb } from "@/lib/server/db";
import { findDraft } from "@/lib/server/nft-drafts";
import { buildDraftMetadata } from "@/lib/server/nft-metadata";
import { pinataReady } from "@/lib/server/pinata";
import { nftGate, refuse, upstreamError } from "../_lib/nft-route";

export const dynamic = "force-dynamic";

/** Checks the artwork, pins the licence and its metadata, and answers what the wallet must register. */
async function handlePost(req: Request) {
  const gate = await nftGate("nft-metadata", 30);
  if (gate) return gate;
  if (!pinataReady()) return refuse(503, "Pinata is not configured yet.");

  const body = await readJsonObject(req, 32 * 1024);
  const draftId = typeof body?.draftId === "string" ? body.draftId : "";
  if (!body || !/^[0-9a-f]{24}$/i.test(draftId)) return refuse(400, "Send the mint and its files.");

  const db = await getDb();
  const draft = await findDraft(db, draftId);
  if (!draft) return refuse(404, "This mint was not found.");

  let result;
  try {
    result = await buildDraftMetadata(db, draft, body);
  } catch (error) {
    return upstreamError(error);
  }
  if (!result.ok) return refuse(result.status, result.error);

  const { mint, registration } = result.draft;
  return noStoreJson({
    ok: true,
    metadataUri: mint!.metadataUri,
    registration,
    floorTez: mutezToTez(registration!.floorMutez),
  });
}

export const POST = withRouteErrors(handlePost);
