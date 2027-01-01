// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";

const { made } = vi.hoisted(() => ({ made: { copy: null as File | null, limit: 0, colours: "" } }));
vi.mock("@/lib/client/compress-image-for-upload", () => ({
  compressImageForUpload: async (file: File, limit: number, colours: string) => {
    Object.assign(made, { limit, colours });
    return made.copy ?? file;
  },
}));

import { photoForSite, siteCopyOf, withPhotoDetails } from "@/lib/client/photo-upload";
import { MAX_UPLOAD_BYTES } from "@/lib/cloudinary-limits";
import { ascii, joined } from "@/lib/photo-data/bytes";
import { exifText } from "@/lib/photo-data/exif";
import { APP1, APP2 } from "@/lib/photo-data/jpeg";
import { xmpText } from "@/lib/photo-data/xmp";
import { NO_PHOTO_DETAILS, type PhotoDetails } from "@/lib/photo-details";
import { cameraBlock, headOf, JFIF, latin1, photo, photoFile, PICTURE, SIZE, xmpBlock } from "@/test/support/photos";

const HIS: PhotoDetails = { ...NO_PHOTO_DETAILS, name: "Hussain Marzooq", copyright: "Hussain Marzooq", website: "https://hussain.art", updatedAt: "2027-01-01T00:00:00.000Z" };
const bytesOf = async (file: Blob) => new Uint8Array(await file.arrayBuffer());
const old = cameraBlock({ main: { 0x0112: { short: 6 }, 0x8298: { text: "www.hussain-marzooq.com" } }, camera: { 0xa001: { short: 65535 }, 0xa002: { long: 6000 }, 0xa003: { short: 4000 }, 0xa431: { text: "073121000601" } }, preview: true });

beforeEach(() => {
  Object.assign(made, { copy: null, limit: 0, colours: "" });
});

/** A camera block's number, wherever in it the field is. */
function numberIn({ data }: { data: Uint8Array }, tag: number) {
  const view = new DataView(data.buffer, data.byteOffset + 6);
  for (let at = 0; at < view.byteLength - 12; at += 2) {
    if (view.getUint16(at) === tag && view.getUint32(at + 4) === 1) return view.getUint16(at + 2) === 3 ? view.getUint16(at + 8) : view.getUint32(at + 8);
  }
  return null;
}
/** A colour profile's block: its name is written with two bytes a letter, as most are. */
const profile = (name: string) => ({ marker: APP2, data: joined(ascii("ICC_PROFILE\0"), Uint8Array.from([1, 1]), Uint8Array.from([...name].flatMap((letter) => [0, letter.charCodeAt(0)]))) });

describe("one photo's details", () => {
  test("change, and the picture is the same byte for byte", async () => {
    const sent = photoFile([JFIF, old], "Le Rituel.jpg");
    const { file, written, left } = await withPhotoDetails(sent, HIS);
    const after = await bytesOf(file);
    expect([file.name, file.type, file.lastModified, left]).toEqual(["Le Rituel.jpg", "image/jpeg", sent.lastModified, null]);
    expect(written).toEqual(["name", "copyright", "website"]);
    expect([...after.subarray(headOf(after).scanAt)]).toEqual([...PICTURE]);
    expect(latin1(after)).not.toContain("hussain-marzooq.com");
  });

  test("are left alone until the page has been saved once, when they already match, and in anything but a JPEG", async () => {
    const sent = photoFile([JFIF, old]);
    expect((await withPhotoDetails(sent, NO_PHOTO_DETAILS)).file).toBe(sent);
    const current = (await withPhotoDetails(sent, HIS)).file;
    expect((await withPhotoDetails(current, HIS)).file).toBe(current);
    const png = new File([ascii("\u0089PNG\r\n\u001a\n")], "logo.png", { type: "image/png" });
    expect(await withPhotoDetails(png, HIS)).toEqual({ file: png, written: [], left: "only JPEG photos are updated" });
    expect((await withPhotoDetails(png, NO_PHOTO_DETAILS)).left).toBeNull();
    const film = new File([new Uint8Array(40)], "film.mp4", { type: "video/mp4" });
    expect(await withPhotoDetails(film, HIS)).toEqual({ file: film, written: [], left: null });
  });

  test("are found however long the hidden data before the picture is", async () => {
    const colours = Array.from({ length: 6 }, () => ({ marker: APP2, data: new Uint8Array(60_000) }));
    const { file, written } = await withPhotoDetails(photoFile([JFIF, ...colours, old]), HIS);
    expect(written).toContain("copyright");
    expect(latin1(await bytesOf(file))).toContain("https://hussain.art");
  });

  test("a file cut short before its picture goes up as it is", async () => {
    const cut = new File([photo([JFIF, old]).subarray(0, 60) as BlobPart], "cut.jpg", { type: "image/jpeg" });
    expect(await withPhotoDetails(cut, HIS)).toEqual({ file: cut, written: [], left: "its hidden data can't be read" });
  });
});

describe("the copy the site keeps", () => {
  const tooBig = (blocks: Parameters<typeof photo>[0]) => new File([photo(blocks) as BlobPart, new Uint8Array(MAX_UPLOAD_BYTES)], "big.jpg", { type: "image/jpeg" });

  test("is the file itself up to the limit", async () => {
    const sent = photoFile([JFIF, old]);
    expect(await siteCopyOf(sent)).toBe(sent);
    expect(made.limit).toBe(0);
  });

  test("over it, is a smaller one that still says what the photo said, corrected for its own size and way up", async () => {
    made.copy = photoFile([JFIF, { marker: APP1, data: ascii("Exif\0\0MM") }], "big.jpg");
    const said = xmpBlock("<dc:title>Le Rituel</dc:title>", 'tiff:Orientation="6" exif:PixelXDimension="6000" photoshop:ICCProfile="Display P3"');
    const copy = await bytesOf(await siteCopyOf(tooBig([JFIF, old, said, profile("sRGB of the original")])));
    const { blocks, scanAt } = headOf(copy);
    expect([...copy.subarray(scanAt)]).toEqual([...PICTURE]);
    expect(blocks.filter(({ marker }) => marker === APP1)).toHaveLength(2);
    expect(exifText(blocks[1]!.data)!.copyright).toBe("www.hussain-marzooq.com");
    const text = latin1(copy);
    for (const fact of ["073121000601", "Le Rituel", 'tiff:Orientation="1"', `exif:PixelXDimension="${SIZE.width}"`]) expect(text).toContain(fact);
    for (const gone of ["Display P3", "o\0r\0i\0g\0i\0n\0a\0l"]) expect(text).not.toContain(gone);
    expect([0x0112, 0xa001, 0xa002, 0xa003].map((tag) => numberIn(blocks[1]!, tag))).toEqual([1, 1, SIZE.width, SIZE.height]);
    expect(made.colours).toBe("srgb");
    expect(made.limit).toBeLessThan(MAX_UPLOAD_BYTES - old.data.length);
  });

  test.each(["Display P3", "Display P3 Gamut with sRGB Transfer"])("a photo in wide colours keeps them, and says so (the browser's name for them: %s)", async (name) => {
    made.copy = photoFile([JFIF, profile(name)], "big.jpg");
    const said = xmpBlock("", 'exif:ColorSpace="65535" photoshop:ICCProfile="Adobe RGB (1998)"');
    const { blocks } = headOf(await bytesOf(await siteCopyOf(tooBig([JFIF, old, said, profile("Adobe RGB (1998)")]))));
    expect(made.colours).toBe("display-p3");
    expect(numberIn(blocks[1]!, 0xa001)).toBe(65535);
    expect(latin1(blocks[2]!.data)).toContain('photoshop:ICCProfile="Display P3"');
    expect(blocks.filter(({ marker }) => marker === APP2)).toEqual([profile(name)]);
  });

  test("when the browser can't redraw it, the file goes up as it is", async () => {
    const sent = tooBig([JFIF, old]);
    expect(await siteCopyOf(sent)).toBe(sent);
  });
});

describe("a photo on its way to the site", () => {
  test("says what was brought up to date in it", async () => {
    const { done, left } = await photoForSite(photoFile([JFIF, old]), { ...HIS, instagram: "by.Hussain.Art" });
    expect([done, left]).toEqual(["Updated in the photo: name, copyright, website, Instagram.", null]);
    const current = await photoForSite((await withPhotoDetails(photoFile([JFIF]), HIS)).file, HIS);
    expect([current.done, current.left]).toEqual([null, null]);
  });

  test("or why it was left as it is", async () => {
    const sent = photoFile([cameraBlock({ main: { 0x013b: { text: "Ali Hassan" } } })], "guest.jpg");
    expect(await photoForSite(sent, HIS)).toEqual({ file: sent, done: null, left: "it names “Ali Hassan”" });
  });

  test("a large picture of another kind becomes a JPEG that carries his details", async () => {
    made.copy = photoFile([JFIF], "poster.jpg");
    const { file, done, left } = await photoForSite(new File([new Uint8Array(MAX_UPLOAD_BYTES + 1)], "poster.png", { type: "image/png" }), HIS);
    const { blocks } = headOf(await bytesOf(file));
    expect(exifText(blocks[1]!.data)).toEqual({ artist: "Hussain Marzooq", copyright: "Hussain Marzooq" });
    expect(xmpText(blocks[2]!.data)!.web).toBe("https://hussain.art");
    expect([done, left]).toEqual(["Updated in the photo: name, copyright, website.", null]);
  });
});
