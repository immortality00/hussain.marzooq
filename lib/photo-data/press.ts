import { ascii, joined, startsWith, textOf, utf8, utf8Within } from "./bytes";

// The press block: where photo software kept the author and the copyright line before XMP, and still does beside it. It is
// only brought up to date in a photo that already has it filled in; XMP carries the rest.

export const PRESS = ascii("Photoshop 3.0\0");
const RESOURCE = ascii("8BIM");
const FIELDS = 0x0404;
/** A fingerprint of the fields: once they change it says they were edited, so it goes. */
const FINGERPRINT = 0x0425;
const COPYRIGHT_FLAG = 0x040a;
const COPYRIGHT_LINK = 0x040b;

const AUTHOR = 80;
const AUTHOR_TITLE = 85;
const COPYRIGHT = 116;
const MAX_BYTES: Record<number, number> = { [AUTHOR]: 32, [AUTHOR_TITLE]: 32, [COPYRIGHT]: 128 };
const IN_UTF8 = Uint8Array.from([0x1c, 1, 90, 0, 3, 0x1b, 0x25, 0x47]);

type Resource = { id: number; /** The whole resource as it is. */ raw: Uint8Array; data: Uint8Array };
type Entry = { record: number; set: number; raw: Uint8Array; data: Uint8Array };

export type PressText = { author: string; authorTitle: string; copyright: string };

export const isPress = (data: Uint8Array) => startsWith(data, PRESS);

function resourcesOf(data: Uint8Array): Resource[] | null {
  const list: Resource[] = [];
  let at = PRESS.length;
  while (at < data.length) {
    const nameEnd = at + 7 + (data[at + 6] ?? 0);
    const sizeAt = nameEnd + ((nameEnd - at) % 2);
    if (sizeAt + 4 > data.length || !startsWith(data.subarray(at), RESOURCE)) return null;
    const view = new DataView(data.buffer, data.byteOffset);
    const size = view.getUint32(sizeAt);
    const start = sizeAt + 4;
    if (start + size > data.length) return null;
    const end = Math.min(data.length, start + size + (size % 2));
    list.push({ id: view.getUint16(at + 4), raw: data.subarray(at, end), data: data.subarray(start, start + size) });
    at = end;
  }
  return list;
}

function entriesOf(data: Uint8Array): Entry[] | null {
  const list: Entry[] = [];
  let at = 0;
  while (at < data.length && data[at] === 0x1c) {
    if (at + 5 > data.length) return null;
    const length = (data[at + 3]! << 8) | data[at + 4]!;
    // A length this large is written another way: never in a photo's own fields.
    if (length > 0x7fff || at + 5 + length > data.length) return null;
    const end = at + 5 + length;
    list.push({ record: data[at + 1]!, set: data[at + 2]!, raw: data.subarray(at, end), data: data.subarray(at + 5, end) });
    at = end;
  }
  return list;
}

const resource = (id: number, data: Uint8Array) =>
  joined(RESOURCE, Uint8Array.from([id >> 8, id & 0xff, 0, 0, 0, 0, data.length >> 8, data.length & 0xff]), data, new Uint8Array(data.length % 2));

const entry = (set: number, data: Uint8Array) => joined(Uint8Array.from([0x1c, 2, set, data.length >> 8, data.length & 0xff]), data);

const filledIn = (entries: Entry[]) => entries.some(({ record, set }) => record === 2 && set !== 0);

function open(data: Uint8Array) {
  const resources = resourcesOf(data);
  const fields = resources?.find(({ id }) => id === FIELDS);
  const entries = resources && entriesOf(fields?.data ?? new Uint8Array());
  return resources && entries ? { resources, entries } : null;
}

/** What the block says; null when it isn't filled in, "unreadable" when it can't be read. */
export function pressText(data: Uint8Array): PressText | null | "unreadable" {
  const block = open(data);
  if (!block) return "unreadable";
  if (!filledIn(block.entries)) return null;
  const read = (set: number) => block.entries.filter((item) => item.record === 2 && item.set === set).map((item) => textOf(item.data)).join("; ");
  return { author: read(AUTHOR), authorTitle: read(AUTHOR_TITLE), copyright: read(COPYRIGHT) };
}

const OURS = [AUTHOR, AUTHOR_TITLE, COPYRIGHT];
const LETTERING = 90;
const plain = (data: Uint8Array) => data.every((byte) => byte < 0x80);
const inUtf8 = (entries: Entry[]) => entries.some(({ raw }) => startsWith(raw, IN_UTF8));
/** The fields that stay as they are. */
const othersIn = (entries: Entry[]) => entries.filter(({ record, set }) => !(record === 2 && OURS.includes(set)) && !(record === 1 && set === LETTERING));

/** What the block can say of these words: as much as it has room for; nothing when its other fields use an older
 * lettering and these need UTF-8, which can't be mixed (XMP carries the words either way). */
export function pressTakes(data: Uint8Array, text: PressText): PressText {
  const entries = open(data)?.entries ?? [];
  const words = [text.author, text.authorTitle, text.copyright];
  if (!inUtf8(entries) && !othersIn(entries).every((item) => plain(item.data)) && !words.every((word) => plain(utf8(word)))) {
    return { author: "", authorTitle: "", copyright: "" };
  }
  const [author, authorTitle, copyright] = words.map((word, index) => textOf(utf8Within(word, MAX_BYTES[OURS[index]!]!)));
  return { author: author!, authorTitle: authorTitle!, copyright: copyright! };
}

/** The block with these words ("" leaves a field out), and the website as Photoshop's copyright link when it had one. */
export function withPressText(data: Uint8Array, text: PressText, website: string): Uint8Array | null {
  const block = open(data);
  if (!block) return null;
  const others = othersIn(block.entries);
  const written = [text.author, text.authorTitle, text.copyright].flatMap((words, index) => (words ? [entry(OURS[index]!, utf8(words))] : []));
  const ofRecord = (test: (record: number) => boolean) => others.filter(({ record }) => test(record)).map(({ raw }) => raw);
  const fields = joined(
    ...ofRecord((record) => record === 1),
    ...(inUtf8(block.entries) || !written.every(plain) ? [IN_UTF8] : []),
    ...ofRecord((record) => record === 2),
    ...written,
    ...ofRecord((record) => record > 2)
  );

  const resources = block.resources.filter(({ id }) => id !== FINGERPRINT);
  return joined(
    PRESS,
    ...resources.map(({ id, raw }) => {
      if (id === FIELDS) return resource(id, fields);
      if (id === COPYRIGHT_FLAG && text.copyright) return resource(id, Uint8Array.from([1]));
      if (id === COPYRIGHT_LINK && website) return resource(id, utf8(website));
      return raw;
    })
  );
}
