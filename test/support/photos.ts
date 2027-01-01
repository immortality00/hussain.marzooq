import { ascii, joined, utf8 } from "@/lib/photo-data/bytes";
import { APP0, APP1, APP13, APP2, readHead, writeHead, type Block, type JpegHead } from "@/lib/photo-data/jpeg";
import { XMP } from "@/lib/photo-data/xmp-packet";

// Small photos with the hidden data real ones carry, built byte by byte so a test can say exactly what must not move.

/** The picture itself: from the scan's marker to the end. */
export const PICTURE = Uint8Array.from([0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0, 1, 2, 3, 250, 9, 0xff, 0xd9]);
const FRAME: Block = { marker: 0xc0, data: Uint8Array.from([8, 0x10, 0xe0, 0x0b, 0x40, 1, 1, 0x11, 0]) };
export const JFIF: Block = { marker: APP0, data: joined(ascii("JFIF\0"), Uint8Array.from([1, 1, 0, 0, 72, 0, 72, 0, 0])) };
/** 2880 × 4320, as FRAME says. */
export const SIZE = { width: 2880, height: 4320 };

export const photo = (blocks: readonly Block[], after: Uint8Array = new Uint8Array()) => joined(writeHead([...blocks, FRAME]), PICTURE, after);
export const photoFile = (blocks: readonly Block[], name = "photo.jpg") => new File([photo(blocks) as BlobPart], name, { type: "image/jpeg", lastModified: 1_700_000_000_000 });
export const headOf = (bytes: Uint8Array) => readHead(bytes) as JpegHead;
export const latin1 = (data: Uint8Array) => new TextDecoder("latin1").decode(data);

type Value = { text: string } | { short: number } | { long: number } | { raw: Uint8Array; type: number };
export type CameraOptions = {
  little?: boolean;
  /** Fields of the first list, by number. */
  main?: Record<number, Value>;
  camera?: Record<number, Value>;
  /** A small preview's list after the first. */
  preview?: boolean;
};

const HEADER = 8;

/** A camera block: the lists first, then the longer values, each at an even position. */
export function cameraBlock({ little = false, main = {}, camera, preview = false }: CameraOptions): Block {
  const sizeOf = (count: number) => 2 + count * 12 + 4;
  const mainCount = Object.keys(main).length + (camera ? 1 : 0);
  const cameraAt = HEADER + sizeOf(mainCount);
  const previewAt = cameraAt + (camera ? sizeOf(Object.keys(camera).length) : 0);
  let end = previewAt + (preview ? sizeOf(1) : 0);
  const values: [number, Uint8Array][] = [];

  const list = (fields: Record<number, Value>, next: number) => {
    const entries = Object.entries(fields).map(([tag, value]) => [Number(tag), value] as const).sort((a, b) => a[0] - b[0]);
    const data = new Uint8Array(sizeOf(entries.length));
    const view = new DataView(data.buffer);
    view.setUint16(0, entries.length, little);
    entries.forEach(([tag, value], index) => {
      const at = 2 + index * 12;
      const raw = "text" in value ? utf8(`${value.text}\0`) : "raw" in value ? value.raw : null;
      view.setUint16(at, tag, little);
      view.setUint16(at + 2, "text" in value ? 2 : "raw" in value ? value.type : "short" in value ? 3 : 4, little);
      view.setUint32(at + 4, raw ? raw.length : 1, little);
      if ("short" in value) view.setUint16(at + 8, value.short, little);
      else if ("long" in value) view.setUint32(at + 8, value.long, little);
      else if (raw!.length <= 4) data.set(raw!, at + 8);
      else {
        end += end % 2;
        view.setUint32(at + 8, end, little);
        values.push([end, raw!]);
        end += raw!.length;
      }
    });
    view.setUint32(data.length - 4, next, little);
    return data;
  };

  const first: Record<number, Value> = { ...main };
  if (camera) first[0x8769] = { long: cameraAt };
  const lists = joined(
    list(first, preview ? previewAt : 0),
    ...(camera ? [list(camera, 0)] : []),
    ...(preview ? [list({ 0x0103: { short: 6 } }, 0)] : [])
  );
  const tiff = new Uint8Array(end);
  const view = new DataView(tiff.buffer);
  tiff.set(ascii(little ? "II" : "MM"));
  view.setUint16(2, 42, little);
  view.setUint32(4, HEADER, little);
  tiff.set(lists, HEADER);
  for (const [at, value] of values) tiff.set(value, at);
  return { marker: APP1, data: joined(ascii("Exif\0\0"), tiff) };
}

export const xmpBlock = (properties: string, attributes = ""): Block => ({
  marker: APP1,
  data: joined(
    XMP,
    utf8(
      `<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/" xmlns:xmpRights="http://ns.adobe.com/xap/1.0/rights/" xmlns:Iptc4xmpCore="http://iptc.org/std/Iptc4xmpCore/1.0/xmlns/" xmlns:tiff="http://ns.adobe.com/tiff/1.0/" xmlns:exif="http://ns.adobe.com/exif/1.0/" ${attributes}>${properties}</rdf:Description></rdf:RDF></x:xmpmeta>${" ".repeat(200)}<?xpacket end="w"?>`
    )
  ),
});

/** One of the press block's fields: its record, its number, its bytes. */
export const pressField = (record: number, set: number, data: Uint8Array) => joined(Uint8Array.from([0x1c, record, set, data.length >> 8, data.length & 0xff]), data);
const resource = (id: number, data: Uint8Array) =>
  joined(ascii("8BIM"), Uint8Array.from([id >> 8, id & 0xff, 0, 0, 0, 0, data.length >> 8, data.length & 0xff]), data, new Uint8Array(data.length % 2));
export const pressBlock = (fields: Uint8Array[], others: [number, Uint8Array][] = []): Block => ({
  marker: APP13,
  data: joined(ascii("Photoshop 3.0\0"), resource(0x0404, joined(...fields)), ...others.map(([id, data]) => resource(id, data))),
});

/** The list an iPhone's HDR photo keeps of its two pictures: the first one's length, and where the second starts. */
export function twoPicturesBlock(firstLength: number, secondAt: number, secondLength: number): Block {
  const data = new Uint8Array(4 + 8 + 2 + 12 + 4 + 32);
  data.set(ascii("MPF\0MM\0*"));
  const view = new DataView(data.buffer, 4);
  view.setUint32(4, 8);
  view.setUint16(8, 1);
  view.setUint16(10, 0xb002);
  view.setUint16(12, 7);
  view.setUint32(14, 32);
  view.setUint32(18, 26);
  view.setUint32(26 + 4, firstLength);
  view.setUint32(26 + 16 + 4, secondLength);
  view.setUint32(26 + 16 + 8, secondAt);
  return { marker: APP2, data };
}
