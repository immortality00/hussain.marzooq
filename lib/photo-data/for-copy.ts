import { joined, startsWith } from "./bytes";
import { hasWideColours } from "./colours";
import { EXIF, isExif, ORIENTATION } from "./exif";
import { APP1, APP13, MAX_BLOCK, openingBlocks, pictureSize, type Block } from "./jpeg";
import { isPress } from "./press";
import { cameraFields, openTiff, SHORT, type Field } from "./tiff";
import { isXmp, named, openPacket, packetData, PHOTOSHOP, takeOut, XMP_MORE } from "./xmp-packet";

// A photo too large for the site is redrawn smaller, and a drawing keeps only the picture: who made it, the camera and
// the rights are carried over from the photo itself, corrected where the copy differs. It is upright, at its own size, in
// the colours it was drawn in, and a single picture.

/** `profile`: the name of its wide colours, or "" for the web's own. */
type Copy = { width: number; height: number; colours: number; profile: string };

const COLOURS = 0xa001;
const WIDTH = 0xa002;
const HEIGHT = 0xa003;

function exifForCopy(data: Uint8Array, copy: Copy): Uint8Array | null {
  const tiff = data.slice(EXIF.length);
  const open = openTiff(tiff);
  if (!open) return null;
  const { view, little, first } = open;
  const put = (fields: Field[], tag: number, value: number) => {
    const field = fields.find((entry) => entry.tag === tag);
    if (field?.type === SHORT) view.setUint16(field.at + 8, value, little);
    else if (field) view.setUint32(field.at + 8, value, little);
  };
  const camera = cameraFields(open);
  put(first.fields, ORIENTATION, 1);
  put(camera, COLOURS, copy.colours);
  put(camera, WIDTH, copy.width);
  put(camera, HEIGHT, copy.height);
  // The next list is the camera's small preview, drawn the way the photo lay.
  view.setUint32(first.nextAt, 0, little);
  return joined(EXIF, tiff);
}

const TIFF = "http://ns.adobe.com/tiff/1.0/";
const CAMERA = "http://ns.adobe.com/exif/1.0/";
/** What only a photo with a second, brighter picture inside says. */
const SECOND_PICTURE = ["http://ns.adobe.com/hdr-gain-map/1.0/", "http://ns.google.com/photos/1.0/container/"];

function xmpForCopy(data: Uint8Array, { width, height, colours, profile }: Copy): Uint8Array | null {
  const packet = openPacket(data);
  if (!packet) return null;
  const facts: [string, string, string | number][] = [
    [TIFF, "Orientation", 1],
    [TIFF, "ImageWidth", width],
    [TIFF, "ImageLength", height],
    [CAMERA, "ColorSpace", colours],
    [CAMERA, "PixelXDimension", width],
    [CAMERA, "PixelYDimension", height],
    [PHOTOSHOP, "ICCProfile", profile],
  ];
  if (!profile) takeOut(packet, PHOTOSHOP, "ICCProfile");
  for (const node of packet.about) {
    for (const [ns, name, value] of facts) {
      const attribute = node.getAttributeNodeNS(ns, name);
      if (attribute) attribute.value = String(value);
      for (const child of named(node, ns, name)) child.textContent = String(value);
    }
    for (const attribute of Array.from(node.attributes)) if (SECOND_PICTURE.includes(attribute.namespaceURI ?? "")) node.removeAttributeNode(attribute);
    for (const child of Array.from(node.children)) if (SECOND_PICTURE.includes(child.namespaceURI ?? "")) child.remove();
  }
  return packetData(packet);
}

const isHidden = ({ marker, data }: Block) =>
  (marker === APP1 && (isExif(data) || isXmp(data) || startsWith(data, XMP_MORE))) || (marker === APP13 && isPress(data));

/** What a photo says about itself, apart from what only describes its own picture (its colour profile, a second picture). */
export const hiddenBlocks = (blocks: readonly Block[]) => blocks.filter(isHidden);

/** The camera's word for colours other than the web's. */
const OTHER_COLOURS = 65535;

/** A smaller copy's blocks with what its photo said. */
export function withHiddenBlocks(copy: readonly Block[], hidden: readonly Block[]): Block[] {
  const size = pictureSize(copy);
  if (!size) return [...copy];
  const own = copy.filter((block) => !isHidden(block));
  const now: Copy = { ...size, ...(hasWideColours(own) ? { colours: OTHER_COLOURS, profile: "Display P3" } : { colours: 1, profile: "" }) };
  const carried = hidden.flatMap((block) => {
    const data = isExif(block.data) ? exifForCopy(block.data, now) : isXmp(block.data) ? xmpForCopy(block.data, now) : block.data;
    return data && data.length <= MAX_BLOCK ? [{ ...block, data }] : [];
  });
  const start = openingBlocks(own);
  return [...own.slice(0, start), ...carried, ...own.slice(start)];
}
