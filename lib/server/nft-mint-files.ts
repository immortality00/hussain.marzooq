import type { Db } from "mongodb";
import {
  couldBeFile,
  exactFileSize,
  FOLDER_MIME,
  MINT_FILE_KINDS,
  MINT_FILE_RULES,
  mintFileName,
  type MintFile,
  type MintFileClaim,
  type MintFileKind,
  type MintFiles,
} from "@/lib/nft/mint-fields";
import { keptFolderBytes } from "./nft-pages";
import { takeOverPinned } from "./nft-pinned";
import { getPinataFile, type PinataFile } from "./pinata";

/** An interactive artwork's folder: one this site pinned itself, whose page it keeps. */
async function folderFile(db: Db, file: PinataFile): Promise<MintFile | null> {
  const size = await keptFolderBytes(db, file.cid);
  return size === null ? null : { id: file.id, cid: file.cid, mimeType: FOLDER_MIME, size, width: null, height: null, name: mintFileName("artifact", FOLDER_MIME) };
}

function pictureFile(kind: MintFileKind, file: PinataFile, claim: MintFileClaim): MintFile | null {
  const rules = MINT_FILE_RULES[kind];
  const allowed = rules.mimeTypes.includes(file.mimeType) && file.size > 0 && file.size <= rules.maxBytes;
  if (!allowed || !couldBeFile(file.size, claim.size)) return null;
  return {
    id: file.id,
    cid: file.cid,
    mimeType: file.mimeType,
    size: exactFileSize(file.size, claim.size),
    width: claim.width,
    height: claim.height,
    name: mintFileName(kind, file.mimeType),
  };
}

/**
 * The three files a draft's metadata points at, read back from Pinata: each of an allowed type and size. The browser
 * only names them; everything else comes from Pinata. A file pinned before (the same picture minted twice) is Pinata's
 * first record, so whose it was is settled here too.
 */
export async function verifiedMintFiles(
  db: Db,
  draftId: string,
  claims: Record<MintFileKind, MintFileClaim>
): Promise<MintFiles | string> {
  const files = {} as MintFiles;
  for (const kind of MINT_FILE_KINDS) {
    const record = await getPinataFile(claims[kind].id);
    const file = claims[kind].folder ? await folderFile(db, record) : pictureFile(kind, record, claims[kind]);
    if (!file) return `The ${kind} file is not an allowed type or size.`;
    await takeOverPinned(db, draftId, record);
    files[kind] = file;
  }
  return files;
}
