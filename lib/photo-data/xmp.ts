import { named, openPacket, packetData, PHOTOSHOP, RDF, takeOut, textsOf, valuesOf, type Packet } from "./xmp-packet";

// Who made a photo, its rights and how to reach him, in XMP. Photoshop, Lightroom, Bridge and search engines read them
// here; it is the only place a website, an email and a phone number have.

const DC = "http://purl.org/dc/elements/1.1/";
const RIGHTS = "http://ns.adobe.com/xap/1.0/rights/";
const IPTC = "http://iptc.org/std/Iptc4xmpCore/1.0/xmlns/";
const XML = "http://www.w3.org/XML/1998/namespace";

const CONTACT = { email: "CiEmailWork", phone: "CiTelWork", city: "CiAdrCity", country: "CiAdrCtry", web: "CiUrlWork" } as const;
type ContactKey = keyof typeof CONTACT;

export type XmpText = { creators: string[]; rights: string; usageTerms: string; jobTitle: string; rightsLink: string } & Record<ContactKey, string>;

/** The contact's parts, whichever of its three spellings a program used. */
function contactOf({ about }: Packet): Map<string, string> {
  const parts = new Map<string, string>();
  for (const contact of about.flatMap((node) => named(node, IPTC, "CreatorContactInfo"))) {
    for (const holder of [contact, ...named(contact, RDF, "Description")]) {
      for (const { namespaceURI, localName, value } of Array.from(holder.attributes)) if (namespaceURI === IPTC && value.trim()) parts.set(localName, value.trim());
      for (const part of Array.from(holder.children)) if (part.namespaceURI === IPTC) parts.set(part.localName, textsOf(part).join(", "));
    }
  }
  return parts;
}

/** Null when the block can't be read. */
export function xmpText(data: Uint8Array | null): XmpText | null {
  const packet = openPacket(data);
  if (!packet) return null;
  const one = (ns: string, name: string) => valuesOf(packet, ns, name)[0] ?? "";
  const contact = contactOf(packet);
  const part = (key: ContactKey) => contact.get(CONTACT[key]) ?? "";
  return {
    creators: valuesOf(packet, DC, "creator"),
    rights: one(DC, "rights"),
    usageTerms: one(RIGHTS, "UsageTerms"),
    jobTitle: one(PHOTOSHOP, "AuthorsPosition"),
    rightsLink: one(RIGHTS, "WebStatement"),
    email: part("email"),
    phone: part("phone"),
    city: part("city"),
    country: part("country"),
    web: part("web"),
  };
}

/** The block with these words ("" takes a property out), everything else as it was. Starts a new one without one. Null
 * when it can't be read. */
export function withXmpText(data: Uint8Array | null, text: XmpText): Uint8Array | null {
  const packet = openPacket(data);
  if (!packet) return null;
  const element = (ns: string, name: string, ...content: (string | Node)[]) => {
    const node = packet.doc.createElementNS(ns, name);
    node.append(...content);
    return node;
  };
  const put = (ns: string, name: string, node: Element | null) => {
    takeOut(packet, ns, name.split(":")[1]!);
    if (node) packet.about[0]!.append(node);
  };
  const simple = (ns: string, name: string, words: string) => put(ns, name, words ? element(ns, name, words) : null);
  const list = (ns: string, name: string, kind: "Seq" | "Alt", words: string) => {
    const item = element(RDF, "rdf:li", words);
    if (kind === "Alt") item.setAttributeNS(XML, "xml:lang", "x-default");
    put(ns, name, words ? element(ns, name, element(RDF, `rdf:${kind}`, item)) : null);
  };

  list(DC, "dc:creator", "Seq", text.creators[0] ?? "");
  list(DC, "dc:rights", "Alt", text.rights);
  list(RIGHTS, "xmpRights:UsageTerms", "Alt", text.usageTerms);
  simple(PHOTOSHOP, "photoshop:AuthorsPosition", text.jobTitle);
  simple(RIGHTS, "xmpRights:WebStatement", text.rightsLink);
  if (text.rights) simple(RIGHTS, "xmpRights:Marked", "True");

  const parts = contactOf(packet);
  for (const key of Object.keys(CONTACT) as ContactKey[]) parts.set(CONTACT[key], text[key]);
  const filled = [...parts].filter(([, words]) => words).map(([name, words]) => element(IPTC, `Iptc4xmpCore:${name}`, words));
  const contact = element(IPTC, "Iptc4xmpCore:CreatorContactInfo", ...filled);
  contact.setAttributeNS(RDF, "rdf:parseType", "Resource");
  put(IPTC, "Iptc4xmpCore:CreatorContactInfo", filled.length ? contact : null);

  return packetData(packet);
}
