// The camera's block is a list of numbered fields. A value of up to four bytes sits in the field itself; a longer one is
// elsewhere in the block, and the field says where.

export const TEXT = 2;
export const SHORT = 3;
export const UTF8_TEXT = 129;
/** Bytes a value of each type takes, by the type's number: 1 a byte, 2 a text, 3 a short number, 4 a long one, 5 a
 * fraction of two long ones, then the same with a sign, and decimals. */
const TYPE_BYTES: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 13: 4 };
const CAMERA_LIST = 0x8769;
const MAX_FIELDS = 1000;

export type Field = { tag: number; type: number; count: number; /** Where its 12 bytes are. */ at: number };
type Fields = { fields: Field[]; /** Where the position of the next list is. */ nextAt: number };
export type Tiff = { view: DataView; little: boolean; first: Fields };
export type Range = { start: number; end: number };

function fieldsAt(view: DataView, little: boolean, at: number): Fields | null {
  if (at < 8 || at + 2 > view.byteLength) return null;
  const count = view.getUint16(at, little);
  const nextAt = at + 2 + count * 12;
  if (count > MAX_FIELDS || nextAt + 4 > view.byteLength) return null;
  const fields = Array.from({ length: count }, (_, index) => {
    const field = at + 2 + index * 12;
    return { tag: view.getUint16(field, little), type: view.getUint16(field + 2, little), count: view.getUint32(field + 4, little), at: field };
  });
  return { fields, nextAt };
}

/** Null when it can't be read. */
export function openTiff(data: Uint8Array): Tiff | null {
  if (data.length < 14) return null;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const order = view.getUint16(0);
  if (order !== 0x4949 && order !== 0x4d4d) return null;
  const little = order === 0x4949;
  const first = view.getUint16(2, little) === 42 ? fieldsAt(view, little, view.getUint32(4, little)) : null;
  return first && { view, little, first };
}

/** Where a field's value is, when it lies in the block. */
export function valueRange({ view, little }: Tiff, field: Field): Range | null {
  const length = (TYPE_BYTES[field.type] ?? 1) * field.count;
  const start = length > 4 ? view.getUint32(field.at + 8, little) : field.at + 8;
  return start + length <= view.byteLength ? { start, end: start + length } : null;
}

/** The camera's own list (exposure, lens, serial numbers), when there is one. */
export function cameraFields({ view, little, first }: Tiff): Field[] {
  const field = first.fields.find((entry) => entry.tag === CAMERA_LIST);
  return (field && fieldsAt(view, little, view.getUint32(field.at + 8, little))?.fields) ?? [];
}

/** A field's 12 bytes, holding one short number or saying where its text is. */
export function fieldBytes(little: boolean, tag: number, value: { number: number } | { text: Uint8Array; at: number }): Uint8Array {
  const bytes = new Uint8Array(12);
  const view = new DataView(bytes.buffer);
  view.setUint16(0, tag, little);
  view.setUint16(2, "number" in value ? SHORT : TEXT, little);
  view.setUint32(4, "number" in value ? 1 : value.text.length, little);
  if ("number" in value) view.setUint16(8, value.number, little);
  else if (value.text.length > 4) view.setUint32(8, value.at, little);
  else bytes.set(value.text, 8);
  return bytes;
}
