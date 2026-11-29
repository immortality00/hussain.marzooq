import { noStoreJson } from "@/app/api/_lib/common";
import { readJsonObject } from "@/app/api/_lib/json-body";
import { changedSinceOpened, recordChangedResponse } from "@/app/api/_lib/record-version";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { collectionSettingsForSave } from "@/lib/nft/collection-settings";
import { getDb } from "@/lib/server/db";
import { readCollectionSettings, writeCollectionSettings } from "@/lib/server/nft-collection";
import { nftGate, refuse } from "../_lib/nft-route";

export const dynamic = "force-dynamic";

const versionDoc = (updatedAt: string | null) => ({ updatedAt: updatedAt ? new Date(updatedAt) : null });

/** The collection's prices and default royalty. Asks first when another device changed them since. */
async function handlePatch(req: Request) {
  const gate = await nftGate("nft-collection", 30, { needsMinting: false });
  if (gate) return gate;

  const body = await readJsonObject(req, 4 * 1024);
  if (!body) return refuse(400, "Send the collection's settings.");
  const parsed = collectionSettingsForSave(body);
  if (!parsed.ok) return refuse(400, parsed.error);

  const db = await getDb();
  const current = await readCollectionSettings(db);
  if (changedSinceOpened(req, versionDoc(current.updatedAt))) return recordChangedResponse(current);

  return noStoreJson({ ok: true, settings: await writeCollectionSettings(db, parsed.value) });
}

export const PATCH = withRouteErrors(handlePatch);
