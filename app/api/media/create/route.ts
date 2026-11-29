import { requireAdminOr401 } from "@/lib/auth/admin";
import { savedAdminMedia } from "@/lib/server/admin-media";
import { getDb } from "@/lib/server/db";
import { isRecord, noStoreJson } from "@/app/api/_lib/common";
import { createMediaItem } from "./_lib/create-media";
import { parseMediaCreate } from "./_lib/parse-create";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const deny = await requireAdminOr401();
  if (deny) return deny;

  const bodyUnknown = (await req.json().catch(() => null)) as unknown;
  if (!isRecord(bodyUnknown)) {
    return noStoreJson({ ok: false, error: "Invalid body" }, { status: 400 });
  }

  const parsed = parseMediaCreate(bodyUnknown);
  if (!parsed.ok) return noStoreJson({ ok: false, error: parsed.error }, { status: parsed.status });

  const db = await getDb();
  const result = await createMediaItem(db, parsed.input);
  if (!result.ok) return noStoreJson({ ok: false, error: result.error }, { status: result.status });

  const { found } = result;
  return noStoreJson({
    ok: true,
    id: String(found._id),
    created: result.created,
    ...(await savedAdminMedia(db, found)),
    ...(result.posterMissing ? { posterMissing: true } : {}),
    ...(result.deliveryError ? { deliveryError: result.deliveryError } : {}),
    ...(result.draftError ? { draftError: result.draftError } : {}),
  });
}
