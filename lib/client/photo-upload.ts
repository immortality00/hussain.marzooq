import { compressImageForUpload } from "@/lib/client/compress-image-for-upload";
import { MAX_UPLOAD_BYTES } from "@/lib/cloudinary-limits";
import { hasWideColours } from "@/lib/photo-data/colours";
import { hiddenBlocks, withHiddenBlocks } from "@/lib/photo-data/for-copy";
import { headLength, readHead, writeHead, type Block, type JpegHead } from "@/lib/photo-data/jpeg";
import { writeDetails } from "@/lib/photo-data/write-details";
import { PHOTO_DETAIL_LABELS, type PhotoDetailField, type PhotoDetails } from "@/lib/photo-details";

// What happens to one of his photos before it goes up: what it says about him is brought up to date, and a smaller copy
// made for the site keeps everything the photo said. Only the admin does this; a visitor's photo is never touched.

const FIRST_LOOK = 256 * 1024;

/** A file ready to go up, and what to say of it: what was brought up to date in it, or the reason it was left as it is. */
export type PreparedFile = { file: File; done: string | null; left: string | null };

/** Reads only as far as the picture starts. Null for anything but a JPEG. */
async function headOf(file: Blob): Promise<JpegHead | null> {
  for (let length = FIRST_LOOK; ; length *= 4) {
    const head = readHead(new Uint8Array(await file.slice(0, length).arrayBuffer()));
    if (head !== "more") return head;
    if (length >= file.size) return null;
  }
}

// The picture is carried over as it is in the file, byte for byte.
const withHead = (file: File, blocks: readonly Block[], scanAt: number) =>
  new File([writeHead(blocks), file.slice(scanAt)], file.name, { type: file.type || JPEG, lastModified: file.lastModified });

type Updated = { file: File; written: PhotoDetailField[]; left: string | null };

const JPEG = "image/jpeg";
/** Why nothing could be written in a file that isn't a JPEG it can read. A film has no details to bring up to date. */
const notWritten = ({ type }: File) => (type === JPEG ? "its hidden data can't be read" : type.startsWith("image/") ? "only JPEG photos are updated" : null);

/** The photo saying what is set in Photo details; the same file when it already does, or when nothing is set yet. */
export async function withPhotoDetails(file: File, details: PhotoDetails): Promise<Updated> {
  if (!details.updatedAt) return { file, written: [], left: null };
  const head = await headOf(file);
  if (!head) return { file, written: [], left: notWritten(file) };
  const result = writeDetails(head.blocks, details);
  if ("left" in result) return { file, written: [], left: result.left };
  return { file: result.changed ? withHead(file, result.blocks, head.scanAt) : file, written: result.written, left: null };
}

/** The copy the site keeps: the file itself up to Cloudinary's limit, else a smaller one in the photo's own colours that
 * says what the photo said. */
export async function siteCopyOf(file: File): Promise<File> {
  if (file.size <= MAX_UPLOAD_BYTES) return file;
  const photo = await headOf(file);
  const hidden = photo ? hiddenBlocks(photo.blocks) : [];
  const colours = photo && hasWideColours(photo.blocks) ? "display-p3" : "srgb";
  const copy = (await compressImageForUpload(file, MAX_UPLOAD_BYTES - headLength(hidden) - 1024, colours)) as File;
  const head = copy !== file && hidden.length ? await headOf(copy) : null;
  return head ? withHead(copy, withHiddenBlocks(head.blocks, hidden), head.scanAt) : copy;
}

const named = (field: PhotoDetailField) => (field === "instagram" ? PHOTO_DETAIL_LABELS[field] : PHOTO_DETAIL_LABELS[field].toLowerCase());

/** One photo on its way to the site. */
export async function photoForSite(file: File, details: PhotoDetails): Promise<PreparedFile> {
  const photo = await withPhotoDetails(file, details);
  const copy = await siteCopyOf(photo.file);
  // Drawn from another kind of picture, the copy is a JPEG that says nothing yet.
  const ready = copy !== photo.file && file.type !== JPEG ? await withPhotoDetails(copy, details) : { ...photo, file: copy };
  return {
    file: ready.file,
    done: ready.written.length ? `Updated in the photo: ${ready.written.map(named).join(", ")}.` : null,
    left: ready.left,
  };
}
