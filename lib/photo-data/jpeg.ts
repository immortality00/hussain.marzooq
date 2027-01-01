// A JPEG is a list of blocks, then the picture. What a photo says about itself (who made it, the camera, the rights, the
// place) is in the blocks, so it can change while the picture's own bytes stay exactly as they are.

export type Block = { marker: number; data: Uint8Array };
export type JpegHead = { blocks: Block[]; /** Where the picture starts. */ scanAt: number };

export const APP0 = 0xe0;
export const APP1 = 0xe1;
export const APP2 = 0xe2;
export const APP11 = 0xeb;
export const APP13 = 0xed;

const START = 0xd8;
const SCAN = 0xda;

/** A block's length is two bytes, and counts them. */
export const MAX_BLOCK = 0xffff - 2;

/** The blocks before the picture; "more" when `bytes` ends before it, null when this isn't a JPEG it can read. */
export function readHead(bytes: Uint8Array): JpegHead | "more" | null {
  if (bytes.length >= 2 && (bytes[0] !== 0xff || bytes[1] !== START)) return null;
  const blocks: Block[] = [];
  let at = 2;
  for (;;) {
    while (bytes[at] === 0xff && bytes[at + 1] === 0xff) at += 1;
    if (at + 4 > bytes.length) return "more";
    const marker = bytes[at + 1]!;
    if (bytes[at] !== 0xff || marker < 0xc0 || (marker >= 0xd0 && marker <= 0xd9)) return null;
    if (marker === SCAN) return { blocks, scanAt: at };
    const length = (bytes[at + 2]! << 8) | bytes[at + 3]!;
    if (length < 2) return null;
    if (at + 2 + length > bytes.length) return "more";
    blocks.push({ marker, data: bytes.subarray(at + 4, at + 2 + length) });
    at += 2 + length;
  }
}

/** How many opening blocks a file starts with: hidden data comes right after them. */
export function openingBlocks(blocks: readonly Block[]): number {
  const first = blocks.findIndex(({ marker }) => marker !== APP0);
  return first < 0 ? blocks.length : first;
}

/** How long the head is once written. */
export const headLength = (blocks: readonly Block[]) => blocks.reduce((length, { data }) => length + 4 + data.length, 2);

export function writeHead(blocks: readonly Block[]): Uint8Array<ArrayBuffer> {
  const head = new Uint8Array(headLength(blocks));
  head.set([0xff, START]);
  let at = 2;
  for (const { marker, data } of blocks) {
    if (data.length > MAX_BLOCK) throw new Error("A block of a JPEG can't be over 64 KB.");
    head.set([0xff, marker, (data.length + 2) >> 8, (data.length + 2) & 0xff], at);
    head.set(data, at + 4);
    at += 4 + data.length;
  }
  return head;
}

/** The picture's size in pixels, from its frame block. */
export function pictureSize(blocks: readonly Block[]): { width: number; height: number } | null {
  const frame = blocks.find(({ marker }) => marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker));
  if (!frame || frame.data.length < 5) return null;
  const [, h1, h2, w1, w2] = frame.data;
  return { height: (h1! << 8) | h2!, width: (w1! << 8) | w2! };
}
