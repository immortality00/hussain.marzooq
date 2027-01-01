import { EXPECTED_VERSION_HEADER, RECORD_CHANGED } from "@/lib/record-changed";
import { asIsoDate, noStoreJson } from "./common";

/** When a record was last saved: a date as the database holds it, or the text a record already read back carries. */
function versionOf(doc: object | null | undefined): string | null {
  const savedAt = (doc as { updatedAt?: unknown } | null | undefined)?.updatedAt;
  return typeof savedAt === "string" ? savedAt : asIsoDate(savedAt);
}

export function changedSinceOpened(req: Request, doc: object | null | undefined) {
  const expected = req.headers.get(EXPECTED_VERSION_HEADER);
  return expected !== null && expected !== (versionOf(doc) ?? "");
}

export function recordChangedResponse(current: unknown) {
  return noStoreJson(
    { ok: false, code: RECORD_CHANGED, error: "This was changed on another device since you opened it.", current },
    { status: 409 }
  );
}
