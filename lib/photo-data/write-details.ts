import { namesHim, photoAddresses, PHOTO_DETAIL_FIELDS, wantedDetail, wantedRightsLink, type PhotoDetailField, type PhotoDetails } from "@/lib/photo-details";
import { exifText, isExif, withExifText, type ExifText } from "./exif";
import { APP1, APP11, APP13, MAX_BLOCK, openingBlocks, type Block } from "./jpeg";
import { withPicturesMoved } from "./multi-picture";
import { isPress, pressTakes, pressText, withPressText, type PressText } from "./press";
import { withXmpText, xmpText, type XmpText } from "./xmp";
import { isXmp } from "./xmp-packet";

/** `written`: the details the photo said differently, or not at all. */
type Written = { blocks: Block[]; changed: boolean; written: PhotoDetailField[] };
export type DetailsResult = Written | { left: string };

const UNREADABLE = { left: "its hidden data can't be read" };

/** A photo with content credentials is signed as it is: any change would make them read as tampered with. */
const isSigned = ({ marker, data }: Block) => marker === APP11 && new TextDecoder("latin1").decode(data.subarray(0, 200)).includes("c2pa");

const exifWanted = (details: PhotoDetails, says: ExifText): ExifText => ({
  artist: wantedDetail(details, "name", says.artist),
  copyright: wantedDetail(details, "copyright", says.copyright),
});

const pressWanted = (details: PhotoDetails, data: Uint8Array, says: PressText): PressText =>
  pressTakes(data, {
    author: wantedDetail(details, "name", says.author),
    authorTitle: wantedDetail(details, "jobTitle", says.authorTitle),
    copyright: wantedDetail(details, "copyright", says.copyright),
  });

function webWanted(details: PhotoDetails, says: string): string {
  const now = photoAddresses(details);
  if (now.length) return now.join(", ");
  const before = [...(details.earlier.website ?? []).map((website) => ({ website, instagram: "" })), ...(details.earlier.instagram ?? []).map((instagram) => ({ website: "", instagram }))];
  return before.flatMap(photoAddresses).some((address) => says.includes(address)) ? "" : says;
}

const xmpWanted = (details: PhotoDetails, says: XmpText): XmpText => ({
  creators: [wantedDetail(details, "name", says.creators.join("; "))].filter(Boolean),
  rights: wantedDetail(details, "copyright", says.rights),
  usageTerms: wantedDetail(details, "usageTerms", says.usageTerms),
  jobTitle: wantedDetail(details, "jobTitle", says.jobTitle),
  rightsLink: wantedRightsLink(details, says.rightsLink).link,
  email: wantedDetail(details, "email", says.email),
  phone: wantedDetail(details, "phone", says.phone),
  city: wantedDetail(details, "city", says.city),
  country: wantedDetail(details, "country", says.country),
  web: webWanted(details, says.web),
});

const FIELD_OF: Record<string, PhotoDetailField> = { artist: "name", author: "name", creators: "name", authorTitle: "jobTitle", rights: "copyright" };

type Said = { field: PhotoDetailField; says: string; wanted: string };

/** What each block says of each detail, beside what it should. A contact's addresses count one by one. */
function saidOf(says: object, wanted: object, details: PhotoDetails): Said[] {
  const was = says as Record<string, unknown>;
  return Object.entries(wanted).flatMap(([key, value]): Said[] => {
    if (key === "rightsLink") return [{ field: wantedRightsLink(details, "").from, says: String(was[key]), wanted: String(value) }];
    if (key !== "web") return [{ field: FIELD_OF[key] ?? (key as PhotoDetailField), says: String(was[key]), wanted: String(value) }];
    const web = String(was[key]);
    const one = (field: "website" | "instagram"): Said[] =>
      photoAddresses({ website: "", instagram: "", [field]: details[field] }).map((address) => ({ field, says: web.includes(address) ? address : web, wanted: address }));
    const each = [...one("website"), ...one("instagram")];
    return each.length ? each : [{ field: "website", says: web, wanted: String(value) }];
  });
}

/** The details a photo said wrong somewhere, or nowhere: one it had right is only filled in where it was missing. */
const toldWrong = (said: Said[]) =>
  PHOTO_DETAIL_FIELDS.filter((field) => {
    const filled = said.filter((item) => item.field === field && item.says);
    return filled.length ? filled.some(({ says, wanted }) => says !== wanted) : said.some((item) => item.field === field && item.wanted);
  });

/** A photo's blocks brought up to date with the details, or why it stays as it is: someone else made it, it is signed, or
 * its hidden data can't be read. Nothing but his own details changes. */
function rewritten(blocks: readonly Block[], details: PhotoDetails): DetailsResult {
  if (blocks.some(isSigned)) return { left: "it carries signed content credentials" };
  const exifAt = blocks.findIndex((block) => block.marker === APP1 && isExif(block.data));
  const xmpAt = blocks.findIndex((block) => block.marker === APP1 && isXmp(block.data));
  const pressAt = blocks.findIndex((block) => block.marker === APP13 && isPress(block.data));
  const dataAt = (index: number) => blocks[index]?.data ?? null;

  const exif = exifAt < 0 ? { artist: "", copyright: "" } : exifText(blocks[exifAt]!.data);
  const xmp = xmpText(dataAt(xmpAt));
  const press = pressAt < 0 ? null : pressText(blocks[pressAt]!.data);
  if (!exif || !xmp || press === "unreadable") return UNREADABLE;

  const names = [exif.artist, press?.author ?? "", ...xmp.creators].flatMap((text) => text.split(";"));
  const other = [...names, exif.copyright, press?.copyright ?? "", xmp.rights].find((text) => !namesHim(text, details));
  if (other) return { left: `it names “${other.trim().replace(/\s+/g, " ").slice(0, 80)}”` };

  const next = { exif: exifWanted(details, exif), xmp: xmpWanted(details, xmp), press: press && pressWanted(details, blocks[pressAt]!.data, press) };
  const said = { exif: saidOf(exif, next.exif, details), xmp: saidOf(xmp, next.xmp, details), press: press && next.press ? saidOf(press, next.press, details) : [] };
  const differs = (items: Said[]) => items.some(({ says, wanted }) => says !== wanted);

  const exifData = differs(said.exif) ? withExifText(dataAt(exifAt), next.exif) : undefined;
  const xmpData = differs(said.xmp) ? withXmpText(dataAt(xmpAt), next.xmp) : undefined;
  const pressData = differs(said.press) && next.press ? withPressText(blocks[pressAt]!.data, next.press, wantedRightsLink(details, "").link) : undefined;
  if (exifData === null || xmpData === null || pressData === null) return UNREADABLE;
  if (!exifData && !xmpData && !pressData) return { blocks: [...blocks], changed: false, written: [] };
  if ([exifData, xmpData, pressData].some((data) => data && data.length > MAX_BLOCK)) return { left: "its hidden data is full" };

  const after: Block[] = blocks.map((block, index) => {
    const data = index === exifAt ? exifData : index === xmpAt ? xmpData : index === pressAt ? pressData : undefined;
    return data ? { ...block, data } : block;
  });
  // A new camera block comes first, after the file's own opening block; a new XMP block after it.
  const start = openingBlocks(after);
  if (exifData && exifAt < 0) after.splice(start, 0, { marker: APP1, data: exifData });
  if (xmpData && xmpAt < 0) after.splice(after.findIndex(({ data }) => isExif(data)) + 1 || start, 0, { marker: APP1, data: xmpData });
  return { blocks: withPicturesMoved(blocks, after), changed: true, written: toldWrong([...said.exif, ...said.xmp, ...said.press]) };
}

/** The same, checked by reading the result back: a photo that wouldn't read as it should stays as it was. */
export function writeDetails(blocks: readonly Block[], details: PhotoDetails): DetailsResult {
  try {
    const result = rewritten(blocks, details);
    if ("left" in result || !result.changed) return result;
    const again = rewritten(result.blocks, details);
    return "left" in again || again.changed ? UNREADABLE : result;
  } catch {
    // A position in a damaged block that leads outside it.
    return UNREADABLE;
  }
}
