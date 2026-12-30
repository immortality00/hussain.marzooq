// The IPFS address of a one-block file: CIDv1, raw codec, sha2-256, base32 ("bafkrei…").
// The collection contract registers only this exact form (NOT_IPFS / BAD_URI otherwise), so the server
// works the address out from the bytes it pinned and checks Pinata stored exactly those bytes.
// Runtime-agnostic: crypto.subtle exists in Node 22 and every browser.

const BASE32 = "abcdefghijklmnopqrstuvwxyz234567";

export function base32(bytes: Uint8Array): string {
  let out = "";
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = ((buffer << 8) | byte) & 0xffff;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(buffer >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(buffer << (5 - bits)) & 31];
  return out;
}

/** Version 1, the codec, sha2-256 (0x12), its 32-byte length, the digest: an address in bytes, as a folder links to it. */
export function cidBytes(codec: number, digest: Uint8Array): Uint8Array {
  if (digest.length !== 32) throw new Error("A sha2-256 digest is 32 bytes.");
  return Uint8Array.from([0x01, codec, 0x12, 0x20, ...digest]);
}

/** "b" + base32 of the address with the raw codec, 0x55. */
export function rawCidFromDigest(digest: Uint8Array): string {
  return `b${base32(cidBytes(0x55, digest))}`;
}

export async function rawCidOf(content: Uint8Array | string): Promise<string> {
  const bytes = typeof content === "string" ? new TextEncoder().encode(content) : content;
  const digest = await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>);
  return rawCidFromDigest(new Uint8Array(digest));
}

// The contract's own check: "ipfs://bafkrei", then 52 characters of a–z and 2–7: the first a–h (it carries the last two
// bits of the hash's length, both zero), the last with its two unused bits zero — 66 bytes in all, so one file has
// exactly one registrable link.
const REGISTRABLE = /^ipfs:\/\/bafkrei[a-h][a-z2-7]{50}[aeimquy4]$/;

export const isRegistrableUri = (value: unknown): value is string =>
  typeof value === "string" && REGISTRABLE.test(value);

/** A string as hex of its UTF-8 bytes: how Michelson `bytes` parameters travel (and how TzKT shows them). */
export function textToHex(text: string): string {
  return Array.from(new TextEncoder().encode(text), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function hexToText(hex: string): string | null {
  if (!/^(?:[0-9a-f]{2})*$/i.test(hex)) return null;
  const bytes = Uint8Array.from(hex.match(/../g) ?? [], (pair) => parseInt(pair, 16));
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

const IPFS_GATEWAY = "https://gateway.pinata.cloud/ipfs/";

/** An `ipfs://` link as an address a browser opens (Pinata's gateway, where the files are pinned); null for anything else. */
export function ipfsGatewayUrl(uri: unknown): string | null {
  if (typeof uri !== "string" || !uri.startsWith("ipfs://")) return null;
  const path = uri.slice("ipfs://".length);
  return /^baf[a-z2-7]{50,100}(?:\/[\w.~-]+)*$/.test(path) ? `${IPFS_GATEWAY}${path}` : null;
}
