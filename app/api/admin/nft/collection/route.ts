import { identityRefusal, requestDevice } from "@/app/api/_lib/admin-identity";
import { noStoreJson } from "@/app/api/_lib/common";
import { readJsonObject } from "@/app/api/_lib/json-body";
import { changedSinceOpened, recordChangedResponse } from "@/app/api/_lib/record-version";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { adminNftHref } from "@/lib/admin-links";
import { collectionSettingsForSave, sameSettings, settingsSummary } from "@/lib/nft/collection-settings";
import { recordChange } from "@/lib/server/alerts/records";
import { getDb } from "@/lib/server/db";
import { readCollectionSettings, writeCollectionSettings } from "@/lib/server/nft-collection";
import { nftGate, refuse } from "../_lib/nft-route";

export const dynamic = "force-dynamic";

const versionDoc = (updatedAt: string | null) => ({ updatedAt: updatedAt ? new Date(updatedAt) : null });

/** The collection's prices and default royalty, once Face ID / Touch ID (or the password) confirms it's you. Asks first
 * when another device changed them since. */
async function handlePatch(req: Request) {
  const gate = await nftGate("nft-collection", 30, { needsMinting: false });
  if (gate) return gate;

  const body = await readJsonObject(req, 16 * 1024);
  if (!body) return refuse(400, "Send the collection's settings.");
  const parsed = collectionSettingsForSave(body);
  if (!parsed.ok) return refuse(400, parsed.error);

  const db = await getDb();
  const current = await readCollectionSettings(db);
  if (changedSinceOpened(req, versionDoc(current.updatedAt))) return recordChangedResponse(current);
  const refusal = await identityRefusal(req, body.identity);
  if (refusal) return refusal;

  const settings = await writeCollectionSettings(db, parsed.value);
  if (!sameSettings(current, parsed.value)) {
    const device = requestDevice(req);
    await recordChange(
      db,
      { title: "Your collection's prices changed", body: `${settingsSummary(parsed.value)}. You changed them on ${device}.`, links: [{ label: "Open the settings", href: adminNftHref("settings") }], by: device },
      new Date()
    );
  }
  return noStoreJson({ ok: true, settings });
}

export const PATCH = withRouteErrors(handlePatch);
