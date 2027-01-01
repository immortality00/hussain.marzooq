// @vitest-environment jsdom
import { describe, expect, test } from "vitest";
import { ascii, joined, utf8 } from "@/lib/photo-data/bytes";
import { exifText } from "@/lib/photo-data/exif";
import { APP1, APP11, headLength, type Block } from "@/lib/photo-data/jpeg";
import { pressText } from "@/lib/photo-data/press";
import { writeDetails } from "@/lib/photo-data/write-details";
import { xmpText } from "@/lib/photo-data/xmp";
import { NO_PHOTO_DETAILS, type PhotoDetails } from "@/lib/photo-details";
import { cameraBlock, headOf, JFIF, latin1, photo, pressBlock, pressField, twoPicturesBlock, xmpBlock } from "@/test/support/photos";

const HIS: PhotoDetails = {
  ...NO_PHOTO_DETAILS,
  name: "Hussain Marzooq",
  copyright: "© Hussain Marzooq",
  website: "https://hussain.art",
  instagram: "by.hussain.art",
  email: "hello@hussain.art",
  city: "Dubai",
  country: "United Arab Emirates",
  updatedAt: "2027-01-01T00:00:00.000Z",
};
const WEB = "https://hussain.art, https://www.instagram.com/by.hussain.art/";

function update(blocks: Block[], details = HIS) {
  const result = writeDetails(blocks, details);
  if ("left" in result) throw new Error(`left: ${result.left}`);
  const find = (marker: string) => result.blocks.find(({ data }) => latin1(data.subarray(0, 40)).startsWith(marker))!;
  return { ...result, exif: () => exifText(find("Exif").data)!, xmp: () => xmpText(find("http://ns.adobe.com/xap").data)!, press: () => pressText(find("Photoshop").data) };
}
const left = (blocks: Block[], details = HIS) => {
  const result = writeDetails(blocks, details);
  return "left" in result ? result.left : null;
};
const all = (blocks: readonly Block[]) => latin1(joined(...blocks.map(({ data }) => data)));

describe("a photo is brought up to date with his details", () => {
  test("one that says nothing gets a camera block and an XMP block, after its opening block", () => {
    const { blocks, written, exif, xmp } = update([JFIF]);
    expect(blocks.map(({ marker }) => marker)).toEqual([JFIF.marker, APP1, APP1]);
    expect(exif()).toEqual({ artist: HIS.name, copyright: HIS.copyright });
    expect(xmp()).toEqual({ creators: [HIS.name], rights: HIS.copyright, usageTerms: "", jobTitle: "", rightsLink: HIS.website, email: HIS.email, phone: "", city: "Dubai", country: "United Arab Emirates", web: WEB });
    expect(written).toEqual(["name", "copyright", "website", "instagram", "email", "city", "country"]);
  });

  test("the old website and the old Instagram are replaced, and nothing of them stays in the file", () => {
    const old = "Hussain Marzooq\rinsta: @hussain.marzooq.visuals\rwww.hussain-marzooq.com\r";
    const { blocks, exif, xmp, press } = update([
      cameraBlock({ main: { 0x013b: { text: "@Hussain.marzooq.visuals" }, 0x8298: { text: old } } }),
      xmpBlock(`<dc:creator><rdf:Seq><rdf:li>@Hussain.marzooq.visuals</rdf:li></rdf:Seq></dc:creator><dc:rights><rdf:Alt><rdf:li xml:lang="x-default">${old}</rdf:li></rdf:Alt></dc:rights>`, 'xmpRights:WebStatement="www.hussain-marzooq.com"'),
      pressBlock([pressField(2, 80, utf8("@Hussain.marzooq.visuals")), pressField(2, 116, utf8(old))], [[0x040b, utf8("www.hussain-marzooq.com")], [0x0425, new Uint8Array(16)]]),
    ]);
    expect(exif()).toEqual({ artist: HIS.name, copyright: HIS.copyright });
    expect([xmp().creators, xmp().rights, xmp().rightsLink]).toEqual([[HIS.name], HIS.copyright, HIS.website]);
    expect(press()).toMatchObject({ author: HIS.name, copyright: HIS.copyright });
    expect(all(blocks)).not.toMatch(/visuals|hussain-marzooq\.com/i);
  });

  test.each([false, true])("the camera's own facts stay where they are, byte for byte (little-endian: %s)", (little) => {
    const note = Uint8Array.from({ length: 64 }, (_, index) => index);
    const block = cameraBlock({
      little,
      main: { 0x010f: { text: "Canon" }, 0x0110: { text: "Canon EOS R5" }, 0x0112: { short: 1 }, 0x013b: { text: "Old Hussain Marzooq name" }, 0x8298: { text: "Hussain Marzooq" } },
      camera: { 0x9003: { text: "2021:04:10 10:39:09" }, 0x927c: { raw: note, type: 7 }, 0xa431: { text: "073121000601" }, 0xa435: { text: "9330000702" } },
      preview: true,
    });
    const { blocks, exif } = update([block]);
    expect(exif()).toEqual({ artist: HIS.name, copyright: HIS.copyright });
    const after = blocks[0]!.data;
    for (const fact of ["Canon EOS R5", "2021:04:10 10:39:09", "073121000601", "9330000702", latin1(note)]) {
      expect(latin1(after).indexOf(fact), fact).toBe(latin1(block.data).indexOf(fact));
    }
    expect(latin1(after)).not.toContain("Old Hussain");
  });

  test.each([
    ["a text", 2, 16, 0],
    ["a number", 5, 1, 8],
  ])("bytes of the old name that another field uses too, as %s, are not wiped", (_, type, count, from) => {
    const block = cameraBlock({ main: { 0x013b: { text: "Hussain Marzooq, before" }, 0x010e: { text: "a title of its own" } } });
    // The first field is made to point into the author's own text.
    const view = new DataView(block.data.buffer, block.data.byteOffset + 6);
    view.setUint16(8 + 2 + 2, type);
    view.setUint32(8 + 2 + 4, count);
    view.setUint32(8 + 2 + 8, view.getUint32(8 + 2 + 12 + 8) + from);
    const { blocks } = update([block], { ...HIS, name: "Hussain.Art" });
    expect(latin1(blocks[0]!.data)).toContain("Hussain Marzooq, before\0");
    expect(exifText(blocks[0]!.data)!.artist).toBe("Hussain.Art");
  });

  test("up to date already: the same blocks, nothing written", () => {
    const once = update([JFIF]).blocks;
    const again = update(once);
    expect([again.changed, again.written]).toEqual([false, []]);
    expect(again.blocks).toEqual(once);
  });

  test("a detail it had right is filled in where it was missing, without being named as updated", () => {
    const camera = cameraBlock({ main: { 0x013b: { text: HIS.name }, 0x8298: { text: "Hussain Marzooq 2019" } } });
    const { changed, written, xmp } = update([camera], { ...NO_PHOTO_DETAILS, name: HIS.name, copyright: HIS.copyright, updatedAt: HIS.updatedAt });
    expect([changed, written]).toEqual([true, ["copyright"]]);
    expect(xmp().creators).toEqual([HIS.name]);
  });

  test("the software's own words stay: the edit note, the title, the keywords, the history", () => {
    const { blocks } = update([
      xmpBlock("<dc:title><rdf:Alt><rdf:li xml:lang=\"x-default\">Le Rituel</rdf:li></rdf:Alt></dc:title><dc:subject><rdf:Bag><rdf:li>veil</rdf:li></rdf:Bag></dc:subject>", 'photoshop:Credit="Apple Photos Generative Edit: Clean Up" photoshop:DateCreated="2021-04-10"'),
    ]);
    const text = all(blocks);
    for (const word of ["Apple Photos Generative Edit: Clean Up", "2021-04-10", "Le Rituel", "veil"]) expect(text).toContain(word);
  });

  test("a contact is read in every spelling, and its other parts stay", () => {
    const asAttributes = xmpBlock('<Iptc4xmpCore:CreatorContactInfo Iptc4xmpCore:CiUrlWork="www.hussain-marzooq.com" Iptc4xmpCore:CiAdrPcode="12345"/>');
    const asElements = xmpBlock('<Iptc4xmpCore:CreatorContactInfo rdf:parseType="Resource"><Iptc4xmpCore:CiUrlWork>www.hussain-marzooq.com</Iptc4xmpCore:CiUrlWork><Iptc4xmpCore:CiAdrPcode>12345</Iptc4xmpCore:CiAdrPcode></Iptc4xmpCore:CreatorContactInfo>');
    const nested = xmpBlock('<Iptc4xmpCore:CreatorContactInfo><rdf:Description Iptc4xmpCore:CiUrlWork="www.hussain-marzooq.com"><Iptc4xmpCore:CiAdrPcode>12345</Iptc4xmpCore:CiAdrPcode></rdf:Description></Iptc4xmpCore:CreatorContactInfo>');
    for (const block of [asAttributes, asElements, nested]) {
      expect(xmpText(block.data)!.web).toBe("www.hussain-marzooq.com");
      const { blocks, xmp } = update([block]);
      expect(xmp()).toMatchObject({ web: WEB, email: HIS.email });
      expect(all(blocks)).toContain("12345");
      expect(all(blocks)).not.toContain("hussain-marzooq.com");
    }
  });
});

describe("what isn't set", () => {
  const says = xmpBlock("", 'photoshop:AuthorsPosition="Photographer" xmpRights:UsageTerms="Ask first"');

  test("stays as the photo says it", () => {
    expect(update([says]).xmp()).toMatchObject({ jobTitle: "Photographer", usageTerms: "Ask first" });
  });

  test("goes when the photo still says something he has since taken away", () => {
    const { written, xmp } = update([says], { ...HIS, earlier: { jobTitle: ["Photographer"] } });
    expect(xmp()).toMatchObject({ jobTitle: "", usageTerms: "Ask first" });
    expect(written).toContain("jobTitle");
  });

  test("usage terms with a link: the link is the photo's rights link too, in XMP and in Photoshop's own field", () => {
    const usageTerms = "All rights reserved: https://hussain.art/licence";
    const photo = [xmpBlock("", 'xmpRights:WebStatement="https://hussain.art"'), pressBlock([pressField(2, 80, utf8(HIS.name))], [[0x040b, utf8("www.hussain-marzooq.com")]])];
    const { blocks, written, xmp } = update(photo, { ...HIS, usageTerms });
    expect(xmp()).toMatchObject({ usageTerms, rightsLink: "https://hussain.art/licence", web: WEB });
    expect(written).toContain("usageTerms");
    expect(latin1(blocks.find(({ data }) => latin1(data).startsWith("Photoshop"))!.data)).toContain("https://hussain.art/licence");
    // Taken away again, the website is the rights link once more.
    const again = update(blocks, { ...HIS, earlier: { usageTerms: [usageTerms] } });
    expect(again.xmp()).toMatchObject({ usageTerms: "", rightsLink: HIS.website });
  });

  test("a website and an Instagram he took away leave the contact too", () => {
    const before = update([JFIF]).blocks;
    const without = { ...HIS, website: "", instagram: "", earlier: { website: [HIS.website], instagram: [HIS.instagram] } };
    const { xmp } = update(before, without);
    expect(xmp()).toMatchObject({ web: "", rightsLink: "", email: HIS.email });
  });
});

describe("a photo that stays as it is", () => {
  test("one that names someone else, as its author or in its copyright line", () => {
    expect(left([cameraBlock({ main: { 0x013b: { text: "Ali Hassan" } } })])).toBe("it names “Ali Hassan”");
    expect(left([xmpBlock("<dc:rights><rdf:Alt><rdf:li xml:lang=\"x-default\">© 2024 Vogue Arabia</rdf:li></rdf:Alt></dc:rights>")])).toBe("it names “© 2024 Vogue Arabia”");
    expect(left([pressBlock([pressField(2, 80, utf8("Ali Hassan"))])])).toBe("it names “Ali Hassan”");
    expect(left([xmpBlock("<dc:creator><rdf:Seq><rdf:li>Hussain Marzooq</rdf:li><rdf:li>Ali Hassan</rdf:li></rdf:Seq></dc:creator>")])).toBe("it names “Ali Hassan”");
    expect(left([cameraBlock({ main: { 0x013b: { text: "Hussain Marzooq; Ali Hassan" } } })])).toBe("it names “Ali Hassan”");
  });

  test("but a line that names nobody is not someone else's", () => {
    expect(left([cameraBlock({ main: { 0x8298: { text: "Copyright (c) 2024. All rights reserved." } } })])).toBeNull();
  });

  test("one signed with content credentials, which any change would break", () => {
    const signed: Block = { marker: APP11, data: joined(ascii("JP"), new Uint8Array(16), ascii("jumdc2pa")) };
    expect(left([JFIF, signed])).toBe("it carries signed content credentials");
  });

  test("one whose hidden data is damaged, without an error", () => {
    const broken = cameraBlock({ main: { 0x010f: { text: "Canon" } } });
    new DataView(broken.data.buffer, broken.data.byteOffset + 6).setUint32(4, 60_000);
    expect(left([broken])).toBe("its hidden data can't be read");
    expect(left([{ marker: APP1, data: joined(ascii("http://ns.adobe.com/xap/1.0/\0"), utf8("<x:xmpmeta>not closed")) }])).toBe("its hidden data can't be read");
    expect(left([{ marker: APP1, data: ascii("Exif\0\0MM") }])).toBe("its hidden data can't be read");
    expect(left([{ ...pressBlock([]), data: joined(ascii("Photoshop 3.0\0"), ascii("8BIM\u0004\u0004\0\0\0\0ÿÿ")) }])).toBe("its hidden data can't be read");
  });

  test("one whose camera block has no room left", () => {
    expect(left([cameraBlock({ camera: { 0x927c: { raw: new Uint8Array(65_400), type: 7 } } })])).toBe("its hidden data is full");
  });
});

describe("the press block", () => {
  test("is filled in only where it already was: an empty one stays empty", () => {
    const { press, blocks } = update([pressBlock([])]);
    expect(press()).toBeNull();
    expect(blocks.some(({ data }) => latin1(data).includes("Photoshop 3.0"))).toBe(true);
  });

  test("keeps its other fields, takes what it has room for, and loses its out-of-date fingerprint", () => {
    const long = { ...HIS, copyright: `Hussain Marzooq ${"é".repeat(120)}` };
    const { blocks, press } = update([pressBlock([pressField(1, 90, Uint8Array.from([0x1b, 0x25, 0x47])), pressField(2, 0, Uint8Array.from([0, 4])), pressField(2, 110, utf8("Apple Photos Generative Edit: Clean Up")), pressField(2, 80, utf8("Hussain"))], [[0x0425, new Uint8Array(16)], [0x03ed, Uint8Array.from([7, 7, 7])]])], { ...long, earlier: { name: ["Hussain"] } });
    const said = press() as { author: string; copyright: string };
    expect(said.author).toBe(HIS.name);
    expect(utf8(said.copyright).length).toBeLessThanOrEqual(128);
    expect(long.copyright.startsWith(said.copyright)).toBe(true);
    const text = all(blocks);
    expect(text).toContain("Apple Photos Generative Edit: Clean Up");
    expect(text).toContain("8BIM\u0003\u00ed");
    expect(text).not.toContain("8BIM\u0004\u0025");
    expect(update(blocks, { ...long, earlier: { name: ["Hussain"] } }).changed).toBe(false);
  });

  test("marks its text as UTF-8 when his words need it, and leaves old lettering alone", () => {
    const plain = update([pressBlock([pressField(2, 80, utf8("Hussain Marzooq"))])]);
    expect(all(plain.blocks)).toContain("\u001c\u0001\u005a\u0000\u0003\u001b%G");
    // A caption in the old one-byte lettering can't sit beside UTF-8 words: XMP alone carries them there.
    const old = update([pressBlock([pressField(2, 120, Uint8Array.from([0x43, 0x61, 0x66, 0xe9])), pressField(2, 80, utf8("Hussain Marzooq"))])]);
    expect(all(old.blocks)).toContain("Caf\u00e9");
    expect(old.xmp().rights).toBe(HIS.copyright);
  });
});

test("an iPhone photo's second picture is still found where the file says it is", () => {
  const second = Uint8Array.from([0xff, 0xd8, 0xff, 0xd9, 77]);
  const before = [cameraBlock({ main: { 0x010f: { text: "Apple" } } }), twoPicturesBlock(0, 0, 0)];
  const firstLength = photo(before).length;
  const listAt = headLength(before.slice(0, 1)) + 4 + 4;
  before[1] = twoPicturesBlock(firstLength, firstLength - listAt, second.length);
  const { blocks } = update(before);

  const file = photo(blocks, second);
  const index = headOf(file).blocks.findIndex(({ data }) => latin1(data).startsWith("MPF\0"));
  const at = headLength(headOf(file).blocks.slice(0, index)) + 4 + 4;
  const view = new DataView(file.buffer, at);
  expect(view.getUint32(26 + 4)).toBe(file.length - second.length);
  expect([...file.subarray(at + view.getUint32(26 + 16 + 8))]).toEqual([...second]);
});
