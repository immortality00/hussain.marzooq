import { inflateSync } from "node:zlib";

// Reads how opaque each pixel of a PNG is: a map layer draws what it shows and leaves the rest empty. Only what the
// lightning picture needs (8 bits or fewer a channel, not interlaced), so no library is.

const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const MOST_PIXELS = 4_000_000;

export type Opacities = { width: number; height: number; values: Uint8Array };

const nearestOf = (left: number, up: number, corner: number) => {
  const guess = left + up - corner;
  const [a, b, c] = [Math.abs(guess - left), Math.abs(guess - up), Math.abs(guess - corner)];
  return a <= b && a <= c ? left : b <= c ? up : corner;
};

export function readOpacities(file: Buffer): Opacities {
  if (file.length < 33 || file.toString("latin1", 1, 4) !== "PNG") throw new Error("not a PNG picture");
  let palette: Buffer | null = null;
  const parts: Buffer[] = [];
  const head = file.subarray(16, 29);
  for (let at = 8; at + 12 <= file.length; ) {
    const length = file.readUInt32BE(at);
    const name = file.toString("latin1", at + 4, at + 8);
    const body = file.subarray(at + 8, at + 8 + length);
    if (name === "tRNS") palette = body;
    if (name === "IDAT") parts.push(body);
    at += 12 + length;
  }
  const width = head.readUInt32BE(0);
  const height = head.readUInt32BE(4);
  const [depth, type, , , interlaced] = [...head.subarray(8)] as [number, number, number, number, number];
  const channels = CHANNELS[type];
  if (!channels || depth > 8 || interlaced || !width || !height || width * height > MOST_PIXELS) throw new Error("a PNG picture of another kind");

  const step = Math.max(1, (channels * depth) >> 3);
  const row = Math.ceil((width * channels * depth) / 8);
  const data = inflateSync(Buffer.concat(parts), { maxOutputLength: (row + 1) * height });
  if (data.length !== (row + 1) * height) throw new Error("a broken PNG picture");

  const values = new Uint8Array(width * height);
  let above: Uint8Array = new Uint8Array(row);
  for (let y = 0; y < height; y++) {
    const filter = data[y * (row + 1)]!;
    const line = data.subarray(y * (row + 1) + 1, (y + 1) * (row + 1));
    for (let i = 0; i < row; i++) {
      const left = i >= step ? line[i - step]! : 0;
      const up = above[i]!;
      const corner = i >= step ? above[i - step]! : 0;
      const guess = filter === 1 ? left : filter === 2 ? up : filter === 3 ? (left + up) >> 1 : filter === 4 ? nearestOf(left, up, corner) : 0;
      line[i] = (line[i]! + guess) & 255;
    }
    for (let x = 0; x < width; x++) {
      let value = 255;
      if (type === 6) value = line[x * 4 + 3]!;
      else if (type === 4) value = line[x * 2 + 1]!;
      else if (type === 3) {
        const index = (line[(x * depth) >> 3]! >> (8 - depth - ((x * depth) & 7))) & ((1 << depth) - 1);
        value = palette && index < palette.length ? palette[index]! : 255;
      }
      values[y * width + x] = value;
    }
    above = line;
  }
  return { width, height, values };
}
