import { createHash } from "node:crypto";
import { listAdminInquiries } from "@/lib/server/admin-lists";
import { ObjectId } from "mongodb";
import { requireAdminOr401 } from "@/lib/auth/admin";
import { getDb } from "@/lib/server/db";
import {
  claimDuplicateWindow,
  consumeFixedWindowRateLimit,
  releaseDuplicateWindow,
} from "@/lib/server/request-guards";
import { queueAdminAlert } from "@/lib/server/admin-alerts";
import { inquiryAlertInput, keepAlert } from "@/lib/server/alerts/attention";
import {
  asNullableString,
  isRecord,
  isValidObjectIdString,
  noStoreJson,
} from "@/app/api/_lib/common";
import { getClientAddress, isValidEmail } from "@/app/api/_lib/public-form-security";
import { formTokenRefusal } from "@/lib/server/form-token";
import { withRouteErrors } from "@/app/api/_lib/route-errors";

export const dynamic = "force-dynamic";

const INQUIRIES_RATE_LIMIT_WINDOW_MS = 10 * 60_000;
const INQUIRIES_RATE_LIMIT_MAX = 6;
const INQUIRIES_DUPLICATE_WINDOW_MS = 2 * 60_000;

export async function GET() {
  const deny = await requireAdminOr401();
  if (deny) return deny;

  return noStoreJson({ ok: true, items: await listAdminInquiries() });
}

async function handlePost(req: Request) {
  const bodyUnknown = (await req.json().catch(() => null)) as unknown;

  if (!isRecord(bodyUnknown)) {
    return noStoreJson({ ok: false, error: "Name is required" }, { status: 400 });
  }

  const honeypot = (asNullableString(bodyUnknown.website) ?? "").trim();
  if (honeypot) {
    return noStoreJson({ ok: true });
  }

  const name = (asNullableString(bodyUnknown.name) ?? "").trim().slice(0, 120);
  const email = (asNullableString(bodyUnknown.email) ?? "")
    .trim()
    .toLowerCase()
    .slice(0, 200);
  const message = (asNullableString(bodyUnknown.message) ?? "").trim().slice(0, 4000);
  const requestedCategory = (asNullableString(bodyUnknown.category) ?? "").trim().slice(0, 120);
  const rawServiceId = (asNullableString(bodyUnknown.serviceId) ?? "").trim();
  const requestedServiceName = (asNullableString(bodyUnknown.serviceName) ?? "")
    .trim()
    .slice(0, 180);

  if (!name) {
    return noStoreJson({ ok: false, error: "Name is required" }, { status: 400 });
  }

  if (!email) {
    return noStoreJson({ ok: false, error: "Email is required" }, { status: 400 });
  }

  if (!isValidEmail(email)) {
    return noStoreJson({ ok: false, error: "Email format is invalid." }, { status: 400 });
  }

  if (!message) {
    return noStoreJson({ ok: false, error: "Message is required" }, { status: 400 });
  }

  let serviceId: string | null = null;
  if (rawServiceId) {
    if (!isValidObjectIdString(rawServiceId)) {
      return noStoreJson({ ok: false, error: "Invalid serviceId" }, { status: 400 });
    }
    serviceId = rawServiceId;
  }

  const tokenRefusal = formTokenRefusal(bodyUnknown.formToken, "inquiry");
  if (tokenRefusal) {
    return noStoreJson({ ok: false, error: tokenRefusal }, { status: 400 });
  }

  const clientAddress = getClientAddress(req);

  const rateLimit = await consumeFixedWindowRateLimit({
    bucket: "public-inquiries",
    key: clientAddress,
    limit: INQUIRIES_RATE_LIMIT_MAX,
    windowMs: INQUIRIES_RATE_LIMIT_WINDOW_MS,
  });

  if (rateLimit.limited) {
    return noStoreJson(
      { ok: false, error: "Too many submissions. Try again later." },
      { status: 429 }
    );
  }

  const db = await getDb();

  let category: string | null = requestedCategory || null;
  let serviceName: string | null = requestedServiceName || null;

  if (serviceId) {
    const service = await db.collection("services").findOne(
      { _id: new ObjectId(serviceId) },
      {
        projection: {
          _id: 1,
          name: 1,
          category: 1,
          isActive: 1,
          isArchived: 1,
        },
      }
    );

    if (!service) {
      return noStoreJson({ ok: false, error: "Unknown serviceId" }, { status: 400 });
    }

    if (service.isActive === false || service.isArchived === true) {
      return noStoreJson(
        { ok: false, error: "This service is not available for booking." },
        { status: 409 }
      );
    }

    serviceName = typeof service.name === "string" ? service.name : serviceName;
    category = typeof service.category === "string" ? service.category : category;
  }

  const duplicateKey = createHash("sha256")
    .update(
      [email, serviceId ?? requestedServiceName ?? "", requestedCategory, message]
        .join("|")
        .toLowerCase()
    )
    .digest("hex");
  const dedupeWindow = { bucket: "public-inquiries-dedupe", key: duplicateKey };

  const dedupe = await claimDuplicateWindow({
    ...dedupeWindow,
    windowMs: INQUIRIES_DUPLICATE_WINDOW_MS,
  });

  if (dedupe.duplicated) {
    return noStoreJson(
      { ok: false, error: "This inquiry looks duplicated. Please wait before sending again." },
      { status: 409 }
    );
  }

  const now = new Date();

  let insertResult;
  try {
    insertResult = await db.collection("inquiries").insertOne({
      name,
      email,
      message,
      category,
      serviceId,
      serviceName,
      status: "new",
      adminNotes: "",
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    });
  } catch (error) {
    await releaseDuplicateWindow(dedupeWindow);
    throw error;
  }

  if (serviceId) {
    await db.collection("services").updateOne(
      { _id: new ObjectId(serviceId) },
      {
        $inc: { inquiriesCount: 1 },
      }
    );
  }

  const id = String(insertResult.insertedId);
  await keepAlert(db, inquiryAlertInput({ id, name, message, serviceName, category }), now);
  queueAdminAlert({ kind: "inquiry", id, name, email, message, serviceName, category });

  return noStoreJson({ ok: true, id });
}

export const POST = withRouteErrors(handlePost);
