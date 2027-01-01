import { ascii, joined, startsWith, textOf, utf8 } from "./bytes";
import { cameraFields, fieldBytes, openTiff, TEXT, UTF8_TEXT, valueRange, type Field } from "./tiff";

// The author and the copyright line in the camera's block. Nothing in the block is ever moved, so the camera's own notes,
// which keep positions of their own, stay whole: the new words go at its end, and the old ones are wiped.

export const EXIF = ascii("Exif\0\0");
const ARTIST = 0x013b;
const COPYRIGHT = 0x8298;
/** Windows keeps the author a second time. */
const WINDOWS_AUTHOR = 0x9c9d;
export const ORIENTATION = 0x0112;

export type ExifText = { artist: string; copyright: string };

const EMPTY = Uint8Array.from([0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 0, 0, 0, 0, 0]);

export const isExif = (data: Uint8Array) => startsWith(data, EXIF);

/** Null when the block can't be read. */
export function exifText(data: Uint8Array): ExifText | null {
  const tiff = data.subarray(EXIF.length);
  const open = openTiff(tiff);
  if (!open) return null;
  const read = (tag: number) => {
    const field = open.first.fields.find((entry) => entry.tag === tag);
    const range = field && (field.type === TEXT || field.type === UTF8_TEXT) ? valueRange(open, field) : null;
    return range ? textOf(tiff.subarray(range.start, range.end)) : "";
  };
  return { artist: read(ARTIST), copyright: read(COPYRIGHT) };
}

/** The block with this author and copyright line ("" leaves the field out), everything else as it was. Starts a new block
 * without one. Null when it can't be read. */
export function withExifText(data: Uint8Array | null, text: ExifText): Uint8Array | null {
  const tiff = (data ? data.subarray(EXIF.length) : EMPTY).slice();
  const open = openTiff(tiff);
  if (!open) return null;
  const { view, little, first } = open;

  const replaced = (field: Field) => [ARTIST, COPYRIGHT, WINDOWS_AUTHOR].includes(field.tag);
  const staying = first.fields.filter((field) => !replaced(field));
  const list: { tag: number; bytes: Uint8Array }[] = staying.map(({ tag, at }) => ({ tag, bytes: tiff.slice(at, at + 12) }));
  // Two fields may share one text: what another field still points to is not wiped.
  const inUse = [...staying, ...cameraFields(open)].map((field) => valueRange(open, field));
  for (const field of first.fields.filter(replaced)) {
    const range = valueRange(open, field);
    if (range && !inUse.some((other) => other && other.start < range.end && range.start < other.end)) tiff.fill(0, range.start, range.end);
  }

  const parts: Uint8Array[] = [tiff];
  let end = tiff.length;
  const add = (part: Uint8Array) => {
    // Positions in the block are even.
    const at = end + (end % 2);
    parts.push(new Uint8Array(at - end), part);
    end = at + part.length;
    return at;
  };
  for (const [tag, words] of [[ARTIST, text.artist], [COPYRIGHT, text.copyright]] as const) {
    const value = joined(utf8(words), new Uint8Array(1));
    if (words) list.push({ tag, bytes: fieldBytes(little, tag, { text: value, at: value.length > 4 ? add(value) : 0 }) });
  }
  // Apple's software shows the author only in a block that says which way up the photo is; saying nothing means upright.
  if (!staying.some(({ tag }) => tag === ORIENTATION)) list.push({ tag: ORIENTATION, bytes: fieldBytes(little, ORIENTATION, { number: 1 }) });

  const count = new Uint8Array(2);
  const next = new Uint8Array(4);
  new DataView(count.buffer).setUint16(0, list.length, little);
  new DataView(next.buffer).setUint32(0, view.getUint32(first.nextAt, little), little);
  view.setUint32(4, add(joined(count, ...list.sort((a, b) => a.tag - b.tag).map(({ bytes }) => bytes), next)), little);
  return joined(EXIF, ...parts);
}
