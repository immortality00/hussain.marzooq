import { Db, ObjectId } from "mongodb";
import { getDb } from "@/lib/server/db";
import {
  findByIdOr404,
  requireAdminObjectId,
  wantsHardDelete,
} from "@/app/api/_lib/admin-route";
import { asString, isRecord, noStoreJson } from "@/app/api/_lib/common";
import { readRowAlerts } from "@/app/api/_lib/alert-reads";
import { inquiryAlertInput, keepAlert } from "@/lib/server/alerts/attention";
import { inquirySourceOf } from "@/lib/visit-source";

export const dynamic = "force-dynamic";

const ALLOWED = new Set(["new", "pending", "replied", "approved", "rejected", "resolved"]);

function hasValidServiceId(serviceId: unknown): serviceId is string {
  return typeof serviceId === "string" && ObjectId.isValid(serviceId);
}

async function incrementServiceInquiriesCount(db: Db, serviceId: string): Promise<void> {
  await db.collection("services").updateOne(
    { _id: new ObjectId(serviceId) },
    {
      $inc: { inquiriesCount: 1 },
    }
  );
}

async function decrementServiceInquiriesCount(db: Db, serviceId: string): Promise<void> {
  await db.collection("services").updateOne(
    { _id: new ObjectId(serviceId) },
    [
      {
        $set: {
          inquiriesCount: {
            $max: [0, { $add: [{ $ifNull: ["$inquiriesCount", 0] }, -1] }],
          },
        },
      },
    ]
  );
}

/** Whether an inquiry counts towards its service's inquiries: active and not suspected spam. */
function counted(doc: Record<string, unknown>) {
  return doc.isArchived !== true && doc.suspectedSpam !== true;
}

const text = (value: unknown) => (typeof value === "string" ? value : "");

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await requireAdminObjectId(ctx);
  if (gate instanceof Response) return gate;
  const { oid } = gate;

  const bodyUnknown = (await req.json().catch(() => null)) as unknown;
  const body = isRecord(bodyUnknown) ? bodyUnknown : {};

  const status = asString(body.status).trim();
  const adminNotes =
    typeof body.adminNotes === "string" ? body.adminNotes.trim().slice(0, 5000) : null;
  const nextArchived = typeof body.isArchived === "boolean" ? body.isArchived : null;
  // Only ever `false`: "Not spam" moves a suspected-spam inquiry to New. Nothing marks one as spam from here.
  const notSpam = body.suspectedSpam === false;

  const db = await getDb();

  const found = await findByIdOr404(db, "inquiries", oid);
  if (found instanceof Response) return found;
  const existing = found.doc;

  const patch: Record<string, unknown> = { updatedAt: new Date() };

  if (status) {
    if (!ALLOWED.has(status)) {
      return noStoreJson({ ok: false, error: "Invalid status" }, { status: 400 });
    }
    patch.status = status;
  }

  if (adminNotes !== null) patch.adminNotes = adminNotes;
  if (nextArchived !== null) patch.isArchived = nextArchived;
  const unflagged = notSpam && existing.suspectedSpam === true;
  const before = counted(existing);
  const after = counted({ ...existing, ...patch, ...(unflagged ? { suspectedSpam: false } : {}) });
  if (unflagged) {
    patch.suspectedSpam = false;
    if (!status) patch.status = "new";
  }

  await db.collection("inquiries").updateOne({ _id: oid }, { $set: patch });
  // Moved out of Suspected spam: its alert is kept now, already read — he is looking at it.
  if (unflagged) {
    const at = existing.createdAt instanceof Date ? existing.createdAt : new Date();
    await keepAlert(
      db,
      inquiryAlertInput({
        id: String(oid),
        name: text(existing.name),
        message: text(existing.message),
        serviceName: existing.serviceName,
        category: existing.category,
        source: inquirySourceOf(existing.source),
      }),
      at
    );
  }
  await readRowAlerts(req, db, "/admin/inquiries", String(oid));

  const serviceId = existing.serviceId;

  if (before !== after && hasValidServiceId(serviceId)) {
    if (after) {
      await incrementServiceInquiriesCount(db, serviceId);
    } else {
      await decrementServiceInquiriesCount(db, serviceId);
    }
  }

  return noStoreJson({ ok: true });
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await requireAdminObjectId(ctx);
  if (gate instanceof Response) return gate;
  const { oid } = gate;

  const hard = wantsHardDelete(req);

  const db = await getDb();

  const found = await findByIdOr404(db, "inquiries", oid);
  if (found instanceof Response) return found;
  const inquiry = found.doc;

  await readRowAlerts(req, db, "/admin/inquiries", String(oid));
  const serviceId = inquiry.serviceId;
  const shouldDecrement = counted(inquiry) && hasValidServiceId(serviceId);

  if (!hard) {
    await db.collection("inquiries").updateOne(
      { _id: oid },
      { $set: { isArchived: true, updatedAt: new Date() } }
    );

    if (shouldDecrement) {
      await decrementServiceInquiriesCount(db, serviceId);
    }

    return noStoreJson({ ok: true, mode: "archived" });
  }

  await db.collection("inquiries").deleteOne({ _id: oid });

  if (shouldDecrement) {
    await decrementServiceInquiriesCount(db, serviceId);
  }

  return noStoreJson({ ok: true, mode: "deleted" });
}