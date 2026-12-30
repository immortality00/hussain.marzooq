import { FOLDER_COVERS, FOLDER_MAX_BYTES, FOLDER_PAGE } from "@/lib/nft/mint-fields";

// An interactive artwork chosen in the editor: one .zip holding its page (index.html) and its cover. Opened in the
// browser; the two files then go to the site as they are.

export type InteractiveArtwork = { page: File; cover: File };

const COVER_NAMES = Object.keys(FOLDER_COVERS);
const NEEDS = `The .zip must hold ${FOLDER_PAGE} and ${COVER_NAMES.join(" or ")}, and nothing else.`;

export const isZip = (file: File) => /\.zip$/i.test(file.name) || file.type === "application/zip" || file.type === "application/x-zip-compressed";

/** What macOS adds to a .zip by itself. */
const isLeftover = (path: string) => path.startsWith("__MACOSX/") || /(^|\/)\.DS_Store$/.test(path);

/** Zipping a folder puts everything inside one: its name isn't part of the artwork. */
function withoutTopFolder(paths: string[]): (path: string) => string {
  const top = paths[0]?.split("/")[0] ?? "";
  const shared = paths.length > 0 && paths.every((path) => path.startsWith(`${top}/`));
  return (path) => (shared ? path.slice(top.length + 1) : path);
}

export async function readArtworkZip(file: File): Promise<InteractiveArtwork> {
  const tooLarge = new Error("The page and its cover can be up to 4 MB together.");
  if (file.size > FOLDER_MAX_BYTES) throw tooLarge;
  const { unzip } = await import("fflate");
  const packed = new Uint8Array(await file.arrayBuffer());
  let unpacked = 0;
  const wanted = ({ name, originalSize }: { name: string; originalSize: number }) => {
    if (isLeftover(name) || name.endsWith("/")) return false;
    unpacked += originalSize;
    return unpacked <= FOLDER_MAX_BYTES;
  };
  const found = await new Promise<Record<string, Uint8Array>>((resolve, reject) => {
    unzip(packed, { filter: wanted }, (error, files) => (error ? reject(new Error("The .zip could not be opened.")) : resolve(files)));
  });
  if (unpacked > FOLDER_MAX_BYTES) throw tooLarge;

  const paths = Object.keys(found);
  const nameOf = withoutTopFolder(paths);
  const files = new Map(paths.map((path) => [nameOf(path), found[path]!]));
  const coverName = COVER_NAMES.find((name) => files.has(name));
  const page = files.get(FOLDER_PAGE);
  if (!page || !coverName || files.size !== 2) throw new Error(NEEDS);
  const cover = files.get(coverName)!;
  const asFile = (bytes: Uint8Array, name: string, type: string) => new File([bytes as Uint8Array<ArrayBuffer>], name, { type });
  return { page: asFile(page, FOLDER_PAGE, "text/html"), cover: asFile(cover, coverName, FOLDER_COVERS[coverName]!) };
}
