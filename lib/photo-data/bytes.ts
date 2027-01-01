// Small helpers for the bytes of a photo's hidden data. No DOM and no Node: the browser writes photos, the tests read them.

const UTF8 = new TextEncoder();

export const utf8 = (text: string) => UTF8.encode(text);

/** One byte per character: the fixed markers hidden data is recognised by. */
export const ascii = (text: string) => Uint8Array.from(text, (ch) => ch.charCodeAt(0));

export function startsWith(data: Uint8Array, marker: Uint8Array): boolean {
  return data.length >= marker.length && marker.every((byte, index) => data[index] === byte);
}

export function joined(...parts: readonly Uint8Array[]): Uint8Array {
  const whole = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }
  return whole;
}

/** Text as photo software stores it: UTF-8, or one byte per character in files from before it. */
export function textOf(data: Uint8Array): string {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(data);
  } catch {
    text = new TextDecoder("windows-1252").decode(data);
  }
  return text.replace(/\0+$/, "").trim();
}

/** The longest start of a text that fits in `max` bytes, never half a character. */
export function utf8Within(text: string, max: number): Uint8Array {
  let data = utf8(text);
  for (let end = text.length; data.length > max; end -= 1) data = utf8(text.slice(0, end - 1).replace(/[\ud800-\udbff]$/, ""));
  return data;
}
