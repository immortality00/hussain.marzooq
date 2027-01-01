import { ascii, startsWith } from "./bytes";
import { APP2, headLength, type Block } from "./jpeg";

// An iPhone's HDR photo is two pictures in one file, and a block near its start lists where each begins and how long it
// is, counted from that list. When the head grows or shrinks, the list has to follow, or the second picture is lost.

const LIST = ascii("MPF\0");
const PICTURES = 0xb002;
const ROW = 16;

const isList = (block: Block) => block.marker === APP2 && startsWith(block.data, LIST);
const dataAt = (blocks: readonly Block[], index: number) => headLength(blocks.slice(0, index)) + 4;

/** `after` with that list moved by as much as its pictures moved from `before`. The same blocks when there is none. */
export function withPicturesMoved(before: readonly Block[], after: readonly Block[]): Block[] {
  const was = before.findIndex(isList);
  const now = after.findIndex(isList);
  const grew = headLength(after) - headLength(before);
  if (was < 0 || now < 0 || grew === 0) return [...after];

  const moved = after[now]!.data.slice();
  const view = new DataView(moved.buffer, moved.byteOffset + LIST.length, moved.length - LIST.length);
  const little = view.getUint16(0) === 0x4949;
  const start = view.getUint32(4, little);
  const listMoved = dataAt(after, now) - dataAt(before, was);
  for (let entry = start + 2; entry < start + 2 + view.getUint16(start, little) * 12; entry += 12) {
    if (view.getUint16(entry, little) !== PICTURES) continue;
    const rows = view.getUint32(entry + 4, little) / ROW;
    const at = view.getUint32(entry + 8, little);
    for (let row = 0; row < rows; row += 1) {
      const size = at + row * ROW + 4;
      const offset = size + 4;
      // The first picture is the file's own: it starts at 0 and holds the head. The others only move.
      if (row === 0) view.setUint32(size, view.getUint32(size, little) + grew, little);
      else if (view.getUint32(offset, little)) view.setUint32(offset, view.getUint32(offset, little) + grew - listMoved, little);
    }
  }
  return after.map((block, index) => (index === now ? { ...block, data: moved } : block));
}
