import { ObjectId } from "mongodb";
import { noStoreJson } from "@/app/api/_lib/common";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { folderCidOf } from "@/lib/nft/ipfs-folder";
import { FOLDER_COVERS, FOLDER_MAX_BYTES, FOLDER_PAGE } from "@/lib/nft/mint-fields";
import { getDb } from "@/lib/server/db";
import { findDraft } from "@/lib/server/nft-drafts";
import { keepPage } from "@/lib/server/nft-pages";
import { pinataReady, pinFolder } from "@/lib/server/pinata";
import { nftGate, refuse, upstreamError } from "../_lib/nft-route";

export const dynamic = "force-dynamic";

/** The form around the two files. */
const FORM_BYTES = 8 * 1024;
const TOO_LARGE = "The page and its cover can be up to 4 MB together.";

const isText = (bytes: Uint8Array) => {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes).trimStart().slice(0, 15).toLowerCase() === "<!doctype html>";
  } catch {
    return false;
  }
};

const startsWith = (bytes: Uint8Array, ...head: number[]) => head.every((value, i) => bytes[i] === value);
const isPicture = (bytes: Uint8Array, type: string) =>
  type === "image/jpeg" ? startsWith(bytes, 0xff, 0xd8, 0xff) : startsWith(bytes, 0x89, 0x50, 0x4e, 0x47);

/**
 * An interactive artwork's folder: its page (index.html) and its cover. The site works the folder's address out itself,
 * pins it and keeps the page, which it serves at play.hussain.art.
 */
async function handlePost(req: Request) {
  const gate = await nftGate("nft-folder", 30);
  if (gate) return gate;
  if (!pinataReady()) return refuse(503, "Pinata is not configured yet.");
  if (Number(req.headers.get("content-length") ?? 0) > FOLDER_MAX_BYTES + FORM_BYTES) return refuse(413, TOO_LARGE);

  const form = await req.formData().catch(() => null);
  const draftId = form?.get("draftId");
  const page = form?.get("page");
  const cover = form?.get("cover");
  if (typeof draftId !== "string" || !/^[0-9a-f]{24}$/i.test(draftId) || !(page instanceof File) || !(cover instanceof File)) {
    return refuse(400, "Send the mint, its page and its cover.");
  }
  if (page.size + cover.size > FOLDER_MAX_BYTES) return refuse(413, TOO_LARGE);
  const coverType = Object.hasOwn(FOLDER_COVERS, cover.name) ? FOLDER_COVERS[cover.name]! : null;
  const [pageBytes, coverBytes] = await Promise.all([page, cover].map(async (file) => new Uint8Array(await file.arrayBuffer())));
  if (!isText(pageBytes!)) return refuse(400, `${FOLDER_PAGE} isn't a web page.`);
  if (!coverType || !isPicture(coverBytes!, coverType)) return refuse(400, "The cover must be cover.jpg or cover.png.");

  const db = await getDb();
  const draft = await findDraft(db, draftId);
  if (!draft) return refuse(404, "This mint was not found.");
  if (draft.state !== "open" && draft.state !== "built") return refuse(409, "This mint is past its uploads.");

  const cid = await folderCidOf([
    { name: FOLDER_PAGE, bytes: pageBytes! },
    { name: cover.name, bytes: coverBytes! },
  ]);
  try {
    const pinned = await pinFolder({
      name: "artifact",
      files: [
        new File([pageBytes!], FOLDER_PAGE, { type: "text/html" }),
        new File([coverBytes!], cover.name, { type: coverType }),
      ],
      keyvalues: { draft: draftId, kind: "artifact" },
    });
    if (pinned.cid !== cid) return refuse(502, "Pinata stored the artwork under an unexpected address. Nothing was minted.");
    await keepPage(db, { cid, page: pageBytes!, bytes: pageBytes!.length + coverBytes!.length, draftId: new ObjectId(draftId) });
    return noStoreJson({ ok: true, id: pinned.id, cid });
  } catch (error) {
    return upstreamError(error);
  }
}

export const POST = withRouteErrors(handlePost);
