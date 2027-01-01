import { ascii, joined, startsWith, utf8 } from "./bytes";

// XMP: the part of a photo's hidden data written as XML, one list of properties. A program may write a property as an
// attribute, as an element or as a list, so reading and taking one out covers all three.

export const XMP = ascii("http://ns.adobe.com/xap/1.0/\0");
export const XMP_MORE = ascii("http://ns.adobe.com/xmp/extension/\0");
export const isXmp = (data: Uint8Array) => startsWith(data, XMP);

export const RDF = "http://www.w3.org/1999/02/22-rdf-syntax-ns#";
export const PHOTOSHOP = "http://ns.adobe.com/photoshop/1.0/";

const START = `<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?>\n`;
const END = `\n<?xpacket end="w"?>`;
const EMPTY = `${START}<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="${RDF}"><rdf:Description rdf:about=""/></rdf:RDF></x:xmpmeta>${END}`;

export type Packet = { doc: Document; /** The elements that hold the properties. */ about: Element[] };

/** A new packet without a block; null when the block can't be read. */
export function openPacket(data: Uint8Array | null): Packet | null {
  const text = data ? new TextDecoder().decode(data.subarray(XMP.length)).replace(/\0+$/, "") : EMPTY;
  const doc = new DOMParser().parseFromString(text, "application/xml");
  const about = named(doc.getElementsByTagNameNS(RDF, "RDF")[0], RDF, "Description");
  return doc.getElementsByTagName("parsererror").length || !about.length ? null : { doc, about };
}

export function packetData({ doc }: Packet): Uint8Array {
  const text = new XMLSerializer().serializeToString(doc);
  return joined(XMP, utf8(text.includes("<?xpacket") ? text : START + text + END));
}

export const named = (parent: Element | undefined, ns: string, name: string) =>
  Array.from(parent?.children ?? []).filter((node) => node.namespaceURI === ns && node.localName === name);

/** An element's texts: its list's items, or its own. */
export function textsOf(node: Element): string[] {
  const items = Array.from(node.getElementsByTagNameNS(RDF, "li"));
  return (items.length ? items : [node]).map((item) => (item.textContent ?? "").trim()).filter(Boolean);
}

export const valuesOf = ({ about }: Packet, ns: string, name: string) =>
  about.flatMap((node) => [node.getAttributeNS(ns, name)?.trim() ?? "", ...named(node, ns, name).flatMap(textsOf)]).filter(Boolean);

export function takeOut({ about }: Packet, ns: string, name: string) {
  for (const node of about) {
    node.removeAttributeNS(ns, name);
    named(node, ns, name).forEach((child) => child.remove());
  }
}
