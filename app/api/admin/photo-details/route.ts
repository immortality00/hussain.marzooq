import { noStoreJson } from "@/app/api/_lib/common";
import { readJsonObject } from "@/app/api/_lib/json-body";
import { changedSinceOpened, recordChangedResponse } from "@/app/api/_lib/record-version";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { requireAdminOr401 } from "@/lib/auth/admin";
import { photoDetailsForSave } from "@/lib/photo-details";
import { getDb } from "@/lib/server/db";
import { readPhotoDetails, writePhotoDetails } from "@/lib/server/photo-details";

export const dynamic = "force-dynamic";

/** What his photos say about him from now on. Asks first when another device changed it since. */
async function handlePatch(req: Request) {
  const deny = await requireAdminOr401();
  if (deny) return deny;

  const body = await readJsonObject(req);
  const parsed = photoDetailsForSave(body);
  if (!body || !parsed.ok) {
    return noStoreJson({ ok: false, error: body && !parsed.ok ? parsed.error : "Invalid body." }, { status: 400 });
  }

  const db = await getDb();
  const current = await readPhotoDetails(db);
  if (changedSinceOpened(req, current)) return recordChangedResponse(current);
  return noStoreJson({ ok: true, details: await writePhotoDetails(db, current, parsed.value) });
}

export const PATCH = withRouteErrors(handlePatch);
