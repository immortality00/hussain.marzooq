import {
  exactFileSize,
  MINT_FILE_KINDS,
  MINT_FILE_RULES,
  type MintFileClaim,
  type MintFileKind,
  type MintFiles,
} from "@/lib/nft/mint-fields";
import { getPinataFile } from "./pinata";

/**
 * The three files a draft's metadata points at, read back from Pinata: each must carry this draft's id
 * and its kind, an allowed type and size. The browser only names them; everything else comes from Pinata.
 */
export async function verifiedMintFiles(
  draftId: string,
  claims: Record<MintFileKind, MintFileClaim>
): Promise<MintFiles | string> {
  const files = {} as MintFiles;
  for (const kind of MINT_FILE_KINDS) {
    const file = await getPinataFile(claims[kind].id);
    const rules = MINT_FILE_RULES[kind];
    if (file.keyvalues.draft !== draftId || file.keyvalues.kind !== kind) {
      return `The ${kind} file was not uploaded for this artwork.`;
    }
    if (!rules.mimeTypes.includes(file.mimeType) || file.size <= 0 || file.size > rules.maxBytes) {
      return `The ${kind} file is not an allowed type or size.`;
    }
    files[kind] = {
      id: file.id,
      cid: file.cid,
      mimeType: file.mimeType,
      size: exactFileSize(file.size, claims[kind].size),
      width: claims[kind].width,
      height: claims[kind].height,
      name: file.name.replace(/[^A-Za-z0-9._-]/g, "-").slice(0, 100) || `${kind}`,
    };
  }
  return files;
}
