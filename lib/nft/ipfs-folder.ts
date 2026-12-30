import { base32, cidBytes } from "./ipfs-cid";

// The IPFS address of a folder of small files (an interactive artwork: its page and its cover), worked out from the
// bytes: CIDv1, dag-pb, files in 256 KB blocks — what Pinata makes of the same files (checked against it 2026-12-30).
// Equal addresses mean equal bytes, so an address that matches is the proof that the network holds these files.

const RAW = 0x55;
const DAG_PB = 0x70;
const BLOCK_BYTES = 262_144;
/** More blocks than this would need a second level of links. A folder here is at most 4 MB: 16 blocks a file. */
const MAX_LINKS = 174;

export type FolderFile = { name: string; bytes: Uint8Array };

const text = (value: string) => new TextEncoder().encode(value);

function join(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

function varint(value: number): Uint8Array {
  const out: number[] = [];
  let rest = value;
  while (rest > 127) {
    out.push((rest % 128) | 128);
    rest = Math.floor(rest / 128);
  }
  return Uint8Array.from([...out, rest]);
}

// Protobuf fields: a run of bytes, and a whole number.
const bytesField = (no: number, value: Uint8Array) => join([varint((no << 3) | 2), varint(value.length), value]);
const numberField = (no: number, value: number) => join([varint(no << 3), varint(value)]);

const link = (cid: Uint8Array, name: string, size: number) =>
  bytesField(2, join([bytesField(1, cid), bytesField(2, text(name)), numberField(3, size)]));

async function addressOf(codec: number, block: Uint8Array): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest("SHA-256", block as Uint8Array<ArrayBuffer>);
  return cidBytes(codec, new Uint8Array(digest));
}

async function fileNode(bytes: Uint8Array): Promise<{ cid: Uint8Array; size: number }> {
  if (bytes.length <= BLOCK_BYTES) return { cid: await addressOf(RAW, bytes), size: bytes.length };
  const blocks: Uint8Array[] = [];
  for (let at = 0; at < bytes.length; at += BLOCK_BYTES) blocks.push(bytes.subarray(at, at + BLOCK_BYTES));
  if (blocks.length > MAX_LINKS) throw new Error("The file is too large for a folder made here.");
  const cids = await Promise.all(blocks.map((block) => addressOf(RAW, block)));
  const about = join([numberField(1, 2), numberField(3, bytes.length), ...blocks.map((block) => numberField(4, block.length))]);
  const node = join([...cids.map((cid, i) => link(cid, "", blocks[i]!.length)), bytesField(1, about)]);
  return { cid: await addressOf(DAG_PB, node), size: bytes.length + node.length };
}

const byName = (a: FolderFile, b: FolderFile) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

export async function folderCidOf(files: FolderFile[]): Promise<string> {
  const sorted = [...files].sort(byName);
  const nodes = await Promise.all(sorted.map((file) => fileNode(file.bytes)));
  const folder = join([...nodes.map((node, i) => link(node.cid, sorted[i]!.name, node.size)), bytesField(1, numberField(1, 1))]);
  return `b${base32(await addressOf(DAG_PB, folder))}`;
}
