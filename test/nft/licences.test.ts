import { createHash } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import LicencePage, { metadata } from "@/app/(site)/licence/page";
import { clauseNumberOf, LICENCE_FILE_NAME, LICENCE_LINK, LICENCE_NAME, LICENCE_TEXT, LICENCE_VERSION, PHOTO_USAGE_TERMS, rightsStatement } from "@/lib/nft/licences";
import { photoDetailsForSave } from "@/lib/photo-details";

// A pinned licence is final for every token registered with it. If this hash changes, the text
// changed: bump LICENCE_VERSION (a new version for new tokens) and update the hash with it.
// v1.0 (2026-11-12): e5ddb918e4a5b1c067587a59ef6712524f54c4251e9f5e515245b5b3c115d25d (Shadownet token #2).
// v1.1 (2026-11-29): 6853a0b8aa180f05828856e7f0ad09f9d04667a06da16522bb909567da33b6f6 (Shadownet token #3).
// v2.0 (2026-11-29, Hussain: "more professional and artistic .. cover everything"; approved the same day with his own
// preamble): the preamble, defined terms and sixteen clauses.
const PINNED = { version: "2.0", sha256: "a0de2f10878881f397c3ef764ad54b94e075e3a3253dc30be0781e573b735b41" };

describe("the collector licence", () => {
  test("its text is exactly the approved version", () => {
    expect(LICENCE_VERSION).toBe(PINNED.version);
    expect(createHash("sha256").update(LICENCE_TEXT).digest("hex")).toBe(PINNED.sha256);
  });

  test("names itself, opens with the artist's preamble, numbers sixteen clauses and gives the contact address", () => {
    expect(LICENCE_TEXT.startsWith(`${LICENCE_NAME}\n\nEvery work is a decision`)).toBe(true);
    expect(LICENCE_TEXT).toContain(
      "To collect the Artwork is to hold that record, to witness the efforts, the struggles, the years of training and failing, the evolution and the soul of the creator."
    );
    expect(LICENCE_TEXT.match(/^\d+\. /gm)).toHaveLength(16);
    expect(LICENCE_TEXT).toContain("Write to the Artist at hussain@hussain.art.");
    expect(LICENCE_FILE_NAME).toBe("hussain-art-collector-licence-v2.0.txt");
  });

  test("the clauses it cites by number are the ones it means", () => {
    expect(clauseNumberOf("Commercial rights — only while the Token carries the Commercial Rights Mark")).toBe(5);
    expect(clauseNumberOf("Never allowed")).toBe(6);
    expect(clauseNumberOf("People in the Artwork")).toBe(7);
    expect(LICENCE_TEXT).toContain("beyond the cropping, resizing and reformatting in clause 5;");
    expect(LICENCE_TEXT).toContain("A breach of the harmful-use rule in clause 6, or of clause 7, ends it at once.");
  });

  test("holds what was decided: the cap, the harmful-use rule; no remix tier, no consent clause, no governing law", () => {
    expect(LICENCE_TEXT).toContain("pornographic or sexualised content");
    expect(LICENCE_TEXT).toContain("up to USD 100,000 of gross revenue in a calendar year");
    expect(LICENCE_TEXT).not.toMatch(/written consent|remix/i);
    expect(LICENCE_TEXT).not.toMatch(/governed by|laws of|courts of|jurisdiction/i);
    // The Artist never withdraws it; nothing lets a person shown pull the work back.
    expect(LICENCE_TEXT).toContain("the Artist will not withdraw it");
  });

  test("any kind of artwork, and what research added: moral rights, AI and data mining, wrapped tokens", () => {
    expect(LICENCE_TEXT).toContain("in every form its files take: image, film, sound, text or anything else");
    expect(LICENCE_TEXT).not.toMatch(/photograph/i);
    expect(LICENCE_TEXT).toContain("moral rights to be named as the author and to object to any distortion");
    expect(LICENCE_TEXT).toContain("Article 4(3) of Directive (EU) 2019/790");
    expect(LICENCE_TEXT).toContain("A wrapped, bridged or derivative token carries no rights of its own");
  });

  test("the rights statement names the year and the licence, and carries the data-mining reservation", () => {
    expect(rightsStatement(2026)).toBe("© 2026 Hussain Marzooq. Hussain.Art Collector Licence v2.0. Text and data mining reserved.");
  });
});

describe("where it is read, and what his photos say of it", () => {
  const words = (text: string) => text.replaceAll("\u00a0", " ").split(/\s+/).filter(Boolean);
  const html = () => renderToStaticMarkup(createElement(LicencePage));

  test("hussain.art/licence holds the licence word for word", () => {
    const shown = html().replace(/<[^>]+>/g, " ").replaceAll("&#x27;", "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
    expect(words(shown)).toEqual(words(LICENCE_TEXT.replace(/^- /gm, "")));
    expect(html().match(/<h2/g)).toHaveLength(16);
    expect([metadata.title, metadata.alternates?.canonical]).toEqual([LICENCE_NAME, "/licence"]);
  });

  test("the usage terms a photo starts from give nothing to anyone but an NFT's owner, and link to it", () => {
    expect(PHOTO_USAGE_TERMS).toBe(
      "All rights reserved, text and data mining included. If this photo is an NFT, its owner may use it under the Hussain.Art Collector Licence v2.0: https://hussain.art/licence"
    );
    expect(PHOTO_USAGE_TERMS.endsWith(LICENCE_LINK)).toBe(true);
    expect(photoDetailsForSave({ name: "Hussain Marzooq", usageTerms: PHOTO_USAGE_TERMS })).toMatchObject({ ok: true, value: { usageTerms: PHOTO_USAGE_TERMS } });
  });
});
