import { noStoreJson } from "@/app/api/_lib/common";
import { readJsonObject } from "@/app/api/_lib/json-body";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { isMintFileKind, MINT_FILE_RULES } from "@/lib/nft/mint-fields";
import { getDb } from "@/lib/server/db";
import { findDraft } from "@/lib/server/nft-drafts";
import { createUploadLink, pinataReady } from "@/lib/server/pinata";
import { nftGate, refuse, upstreamError } from "../_lib/nft-route";

export const dynamic = "force-dynamic";

const FIXED_NAMES = { display: "display.jpg", thumbnail: "thumbnail.jpg" } as const;

function artifactName(value: unknown) {
  const name = typeof value === "string" ? value.replace(/[^A-Za-z0-9._-]/g, "-").replace(/^[.-]+/, "").slice(0, 100) : "";
  return name || "original";
}

async function handlePost(req: Request) {
  const gate = await nftGate("nft-upload-link", 120);
  if (gate) return gate;
  if (!pinataReady()) return refuse(503, "Pinata is not configured yet.");

  const body = await readJsonObject(req, 2 * 1024);
  const draftId = typeof body?.draftId === "string" ? body.draftId : "";
  const kind = body?.kind;
  if (!body || !/^[0-9a-f]{24}$/i.test(draftId) || !isMintFileKind(kind)) {
    return refuse(400, "Send the mint and the kind of file.");
  }

  const draft = await findDraft(await getDb(), draftId);
  if (!draft) return refuse(404, "This mint was not found.");
  if (draft.state !== "open" && draft.state !== "built") return refuse(409, "This mint is past its uploads.");

  try {
    const url = await createUploadLink({
      draftId,
      kind,
      fileName: kind === "artifact" ? artifactName(body.fileName) : FIXED_NAMES[kind],
    });
    return noStoreJson({ ok: true, url, maxBytes: MINT_FILE_RULES[kind].maxBytes });
  } catch (error) {
    return upstreamError(error);
  }
}

export const POST = withRouteErrors(handlePost);
