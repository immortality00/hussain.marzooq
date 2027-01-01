import { adminWrite } from "@/lib/client/admin-store";
import type { PhotoDetails, PhotoDetailValues } from "@/lib/photo-details";
import { expectVersion, throwIfRecordChanged } from "@/lib/record-changed";

export async function savePhotoDetails(values: PhotoDetailValues, expected: string | null | undefined): Promise<PhotoDetails> {
  const res = await adminWrite(
    "/api/admin/photo-details",
    { method: "PATCH", headers: { "Content-Type": "application/json", ...expectVersion(expected) }, body: JSON.stringify(values) },
    ["photoDetails"]
  );
  const body = ((await res.json().catch(() => null)) ?? {}) as { details?: PhotoDetails; error?: unknown };
  if (!res.ok || !body.details) {
    throwIfRecordChanged(body);
    throw new Error(typeof body.error === "string" ? body.error : `Request failed (${res.status}).`);
  }
  return body.details;
}
