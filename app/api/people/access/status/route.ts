import { noStoreJson } from "@/app/api/_lib/common";
import { readJsonObject } from "@/app/api/_lib/json-body";
import { getClientAddress } from "@/app/api/_lib/public-form-security";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { fromAnotherSite } from "@/lib/auth/same-site";
import { consumeFixedWindowRateLimit } from "@/lib/server/request-guards";
import { personUnlockedHere } from "@/lib/server/public-people";

export const dynamic = "force-dynamic";

const STATUS_LIMIT = 60;
const STATUS_WINDOW_MS = 10 * 60 * 1000;

// Asked once by a password-protected profile's lock page: does this browser's unlock
// cookie open it? Answers only yes or no, and reads nothing but the profile's own record.
async function handlePost(req: Request) {
  if (fromAnotherSite(req)) {
    return noStoreJson({ ok: false, error: "Not allowed." }, { status: 403 });
  }

  const body = await readJsonObject(req, 1024);
  const slug = typeof body?.slug === "string" ? body.slug.trim().slice(0, 100) : "";
  if (!slug) {
    return noStoreJson({ ok: false, error: "Invalid body." }, { status: 400 });
  }

  const rateLimit = await consumeFixedWindowRateLimit({
    bucket: "person-access-status",
    key: getClientAddress(req),
    limit: STATUS_LIMIT,
    windowMs: STATUS_WINDOW_MS,
  });
  if (rateLimit.limited) {
    return noStoreJson({ ok: false, error: "Too many requests. Try again later." }, { status: 429 });
  }

  return noStoreJson({ ok: true, unlocked: await personUnlockedHere(slug) });
}

export const POST = withRouteErrors(handlePost);
