import { revalidatePath } from "next/cache";
import { revalidateMediaSurfaces } from "@/app/api/_lib/revalidate";
import { findByIdOr404, requireAdminObjectId } from "@/app/api/_lib/admin-route";
import { readRowAlerts } from "@/app/api/_lib/alert-reads";
import { asNullableString, isRecord, noStoreJson } from "@/app/api/_lib/common";
import { getDb } from "@/lib/server/db";
import { MIN_PERSON_PASSWORD_LENGTH, hashPassword, makeAccessToken } from "@/lib/password-gate";
import { getRemovalRequestHistory, getRemovalRequestQueue } from "@/lib/server/removal-requests";
import { storedPerson } from "@/lib/server/admin-lists";
import {
  checkPersonMediaPageUsage,
  hidePersonMedia,
  syncPersonMediaDelivery,
} from "@/app/api/people/_lib/person-media";

/** A request decided — approved or dismissed — reads its alert, and answers with the queue as it is now. */
async function decided(
  req: Request,
  db: Awaited<ReturnType<typeof getDb>>,
  oid: Parameters<typeof storedPerson>[1],
  deliveryError: string | null = null
) {
  await readRowAlerts(req, db, "/admin/removal-requests", String(oid));
  const [items, history, person] = await Promise.all([
    getRemovalRequestQueue(),
    getRemovalRequestHistory(),
    storedPerson(db, oid),
  ]);
  return noStoreJson({ ok: true, removal: { items, history }, person, ...(deliveryError ? { deliveryError } : {}) });
}

export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await requireAdminObjectId(ctx);
  if (gate instanceof Response) return gate;
  const { id, oid } = gate;

  const body = (await req.json().catch(() => null)) as unknown;
  if (!isRecord(body)) return noStoreJson({ ok: false, error: "Invalid body" }, { status: 400 });

  const action = (asNullableString(body.action) ?? "").trim();
  if (action !== "approve" && action !== "dismiss") {
    return noStoreJson({ ok: false, error: "Unknown action." }, { status: 400 });
  }

  const db = await getDb();
  const found = await findByIdOr404(db, "people_profiles", oid, {
    projection: { name: 1, slug: 1 },
  });
  if (found instanceof Response) return found;
  const { doc } = found;

  const slug = typeof doc.slug === "string" ? doc.slug : null;
  const name = typeof doc.name === "string" ? doc.name : "";
  const now = new Date();

  if (action === "dismiss") {
    await db.collection("people_profiles").updateOne(
      { _id: oid },
      {
        $set: { updatedAt: now },
        $unset: { removalRequestedAt: "", removalRequestEmail: "", removalRequestReason: "" },
      }
    );
    await db
      .collection("removal_requests")
      .updateMany({ personId: id, status: "pending" }, { $set: { status: "dismissed", decidedAt: now } });

    revalidatePath("/admin/removal-requests");
    return decided(req, db, oid);
  }

  const password = (asNullableString(body.password) ?? "").trim();
  if (password.length < MIN_PERSON_PASSWORD_LENGTH) {
    return noStoreJson(
      { ok: false, error: `Password must be at least ${MIN_PERSON_PASSWORD_LENGTH} characters.` },
      { status: 400 }
    );
  }

  const usage = await checkPersonMediaPageUsage(db, id, [name], body.clearPageUsages === true);
  if (usage) return usage;

  const accessToken = makeAccessToken();
  const passwordHash = await hashPassword(password);

  await db.collection("people_profiles").updateOne(
    { _id: oid },
    {
      $set: {
        isPrivate: true,
        accessToken,
        passwordHash,
        removalApprovedAt: now,
        updatedAt: now,
      },
      $unset: { removalRequestedAt: "", removalRequestEmail: "", removalRequestReason: "" },
    }
  );

  await hidePersonMedia(db, id, name, now);
  const deliveryError = await syncPersonMediaDelivery(db, id, name);

  await db
    .collection("removal_requests")
    .updateMany({ personId: id, status: "pending" }, { $set: { status: "approved", decidedAt: now } });

  revalidatePath("/admin/removal-requests");
  revalidateMediaSurfaces();
  if (slug) revalidatePath(`/people/${slug}`);

  return decided(req, db, oid, deliveryError);
}
