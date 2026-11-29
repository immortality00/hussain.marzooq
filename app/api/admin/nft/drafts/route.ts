import { noStoreJson } from "@/app/api/_lib/common";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { collectionReady } from "@/lib/nft/collection-settings";
import { getDb } from "@/lib/server/db";
import { readCollectionSettings } from "@/lib/server/nft-collection";
import { createDraft } from "@/lib/server/nft-drafts";
import { pinataReady } from "@/lib/server/pinata";
import { nftGate, refuse } from "../_lib/nft-route";

export const dynamic = "force-dynamic";

/** A new mint draft: the server's id every upload link and pinned file of this artwork carries. */
async function handlePost() {
  const gate = await nftGate("nft-draft", 60);
  if (gate) return gate;
  if (!pinataReady()) return refuse(503, "Pinata is not configured yet.");

  const db = await getDb();
  if (!collectionReady(await readCollectionSettings(db))) {
    return refuse(409, "Set the collection's prices on the Collections page first.");
  }
  return noStoreJson({ ok: true, draftId: await createDraft(db) });
}

export const POST = withRouteErrors(handlePost);
