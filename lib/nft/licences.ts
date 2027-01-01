import { SITE_EMAIL } from "@/lib/site-emails";

// The licence every token minted from the site carries. Its text is pinned to IPFS and linked
// from the token's final metadata, so it can never change for a token already registered:
// any edit here is a new version (bump LICENCE_VERSION). test/nft/licences.test.ts pins the
// text's hash so an accidental edit fails.

export const LICENCE_VERSION = "2.0";
export const licenceNameOf = (version: string) => `Hussain.Art Collector Licence v${version}`;
export const LICENCE_NAME = licenceNameOf(LICENCE_VERSION);
export const LICENCE_FILE_NAME = `hussain-art-collector-licence-v${LICENCE_VERSION}.txt`;

// v2.0 (2026-11-29, Hussain: "more professional and artistic .. cover everything"; approved the same day with his
// own preamble, "so when someone reads the contracts they see this first"): the preamble, defined terms, then
// sixteen clauses. Every decided point stands (display for every owner; commercial rights only with the
// mark, capped; no alteration, re-minting, AI or trademark; the harmful-use rule; the people shown; credit; rights
// follow the token; no remix tier, no consent clause, no withdrawal clause, no governing-law clause). Added from
// research: exhibitions, moral rights, an express text-and-data-mining reservation (EU Directive 2019/790, art. 4(3),
// which the AI Act makes general-purpose AI providers respect), metadata kept intact, no false endorsement, wrapped,
// bridged and fractional tokens, the files and networks, keys and taxes, liability by what the Artist received,
// notices, severability, no waiver.

export const LICENCE_PREAMBLE = [
  "Every work is a decision — light, movement, a moment that does not return, composed and held. Minted here, it becomes a single record on the chain, registered by the artist and carried by its collector.",
  "To collect the Artwork is to hold that record, to witness the efforts, the struggles, the years of training and failing, the evolution and the soul of the creator.",
];

/**
 * Hussain's statement, word for word: it opens the licence, the contracts' description (the contracts repo,
 * tezos/deploy/metadata.py) and every token's metadata file, on a line of its own (`artistStatement`; Hussain, NFT3c:
 * "the statement comes first before anything .. so for those who read metadata .. they see it directly"). Never in a
 * token's description, which is his words about that artwork alone. One paragraph, no line break: a metadata file is
 * JSON, where a break reads as "\n" (Hussain at Gate 2: "this need fixing").
 */
export const ARTIST_STATEMENT = LICENCE_PREAMBLE.join(" ");

/** Each clause's title and its text; a line of its own starts with "- " where it is one of a list. */
export const LICENCE_CLAUSES: readonly (readonly [title: string, text: string])[] = [
  [
    "Words used here",
    [
      "The Artist is Hussain Marzooq, who publishes as Hussain.Art.",
      "The Artwork is the work the Token points to, in every form its files take: image, film, sound, text or anything else.",
      "The Token is the token linked to this licence and registered by the Artist's collection contract on the Tezos blockchain, or a copy of it in an edition.",
      "You, the Owner, are the person or organisation that lawfully holds the Token in a wallet they control, or that is entitled to take it back from a marketplace, escrow, lending or wrapping contract holding it for them.",
      "The Commercial Rights Mark is the mark the Artist's collection contract can set on a single-copy Token. It shows on the chain and travels with the Token.",
      "Commercial use is any use that earns money or business advantage: selling or promoting products, services or brands, sponsored or advertising content, or licensing to others. Offering or selling the Token itself is never commercial use, and neither is an exhibition by a gallery, museum, festival or cultural institution, even where admission is charged, as long as the Artwork promotes nothing else.",
    ].join("\n"),
  ],
  [
    "How this licence works",
    "Holding the Token means you accept this licence. It applies to each lawful Owner in turn, for as long as they hold the Token, and each copy of an edition carries it for its own Owner. A Token taken by theft, fraud or any other unlawful means carries no rights.",
  ],
  [
    "What you hold",
    "You own the Token: a record on the blockchain. The Artist keeps the copyright in the Artwork and every right not given to you here — including the Artist's moral rights to be named as the author and to object to any distortion of the Artwork, which this licence never transfers or waives. No physical object comes with the Token unless the Artist says so in writing.",
  ],
  [
    "Display — every Owner",
    [
      "Worldwide, free of royalties and non-exclusive, while you hold the Token, you may:",
      "- display the Artwork privately and publicly — at home, online, in virtual worlds and in exhibitions — as long as it is not commercial use;",
      "- let a gallery, museum, festival or curator display it for you, on these same terms;",
      "- make one physical copy for your own display, not for sale;",
      "- keep copies of its files, for backup and display;",
      "- show the Artwork to offer the Token for sale, and sell, give or transfer the Token freely.",
    ].join("\n"),
  ],
  [
    "Commercial rights — only while the Token carries the Commercial Rights Mark",
    "While the Token carries the Commercial Rights Mark, you may also make commercial use of the Artwork — on products, merchandise, packaging, advertising, publications, film and other media — up to USD 100,000 of gross revenue in a calendar year, from all such uses together. You may crop, resize or reformat the whole Artwork to fit a format, never isolating a person shown in it. Printers, manufacturers and platforms may act for you to make and sell those things, never using the Artwork for themselves. These rights are non-exclusive. Anything above the limit, or any use not described here, needs a written agreement with the Artist.",
  ],
  [
    "Never allowed",
    [
      "Whoever you are, and whatever the Token carries, you may not:",
      "- alter the Artwork or make new works from it, beyond the cropping, resizing and reformatting in clause 5;",
      "- mint, tokenise or register the Artwork, or anything made from it, on any blockchain or platform;",
      "- use the Artwork to train, fine-tune, prompt or condition any AI or machine-learning system, put it in a dataset, or make AI-generated content from it;",
      "- register the Artwork, or anything made from it, as a trademark or design, or claim to be its author;",
      "- suggest that the Artist endorses you, a product, a brand or a cause;",
      "- remove or change the Artist's name, or the rights information, in the Artwork's files or the Token's metadata;",
      "- grant any of these rights to anyone, apart from the Token;",
      "- use the Artwork, alone or combined with anything else, for: discrimination or hate speech against any person or group; pornographic or sexualised content; promoting violence, self-harm or terrorism; harassment, bullying or defamation; misleading content, scams or impersonation; or anything unlawful where it is used.",
      "The Artist expressly reserves the use of the Artwork for text and data mining, including under Article 4(3) of Directive (EU) 2019/790.",
    ].join("\n"),
  ],
  [
    "People in the Artwork",
    [
      "Where people appear in the Artwork, keep them as the Artist made them. You may display the Artwork as a whole. You may not:",
      "- crop, isolate, edit or alter a person's face or body, or combine them with other images;",
      "- use a person's image, likeness or voice for AI content, deepfakes or avatars;",
      "- present a person as endorsing anything, or as having any belief, health condition, sexuality, religion or political view;",
      "- name, tag, locate or contact a person shown, or try to find out who they are, unless they made that public themselves.",
    ].join("\n"),
  ],
  [
    "Credit",
    'Credit the Artist as "Hussain Marzooq" wherever the Artwork is shown and it is reasonably possible: on an exhibition label, a caption, a publication or a product\'s credits.',
  ],
  [
    "When the Token moves on",
    "These rights belong to the Token, never to a person apart from it. When the Token leaves you — sold, given or transferred — your rights end at once and its new Owner receives them, the commercial rights included while the Token carries the Commercial Rights Mark. If you held commercial rights, you have 60 days to sell products already made, and may make no new ones. Burning the Token ends this licence. A Token split into fractions or shares, or held by a group, gives display rights only. A wrapped, bridged or derivative token carries no rights of its own: they stay with whoever can redeem the Token itself.",
  ],
  [
    "The Artist's promises",
    "The Artist is the author of the Artwork and may grant this licence. While you keep to it, the Artist will not withdraw it, and will not mint the Artwork as another token beyond its stated edition. The Artist may still exhibit, publish and reproduce the Artwork, sell prints and physical editions of it, and license it to others — and may record its exhibitions, publications and awards in the Token's history on the chain, where they travel with the Token.",
  ],
  [
    "Files and networks",
    "The Token points to the Artwork's files on IPFS, a public network. The Artist pins them, and anyone — you included — may pin them too. The blockchain, IPFS, wallets, marketplaces and gateways are run by others: the Artist does not control them and is not responsible for them. You are responsible for your wallet and its keys, network costs and any taxes on your Token.",
  ],
  [
    "If this licence is broken",
    "If you break this licence and do not put it right within 30 days of being told, it ends for you. A breach of the harmful-use rule in clause 6, or of clause 7, ends it at once. When it ends, stop every use of the Artwork you control. The Token's next lawful Owner receives this licence anew.",
  ],
  [
    "No guarantees",
    "The Artwork and the Token come as they are. The Artist makes no promise about their value, about what anyone will pay for them, or about their availability on any network or platform.",
  ],
  [
    "Limits of liability",
    "To the fullest extent the law allows, the Artist is not liable for indirect or consequential loss, or for loss of profit, data or opportunity. The Artist's total liability to you is limited to what the Artist received for your Token: its price on a first sale, or the royalty on a resale.",
  ],
  [
    "Notices",
    `Write to the Artist at ${SITE_EMAIL.hussain}. The Artist may write to you through any contact you have given, or by a notice on hussain.art naming the Token.`,
  ],
  [
    "This text",
    'This licence is the whole agreement on how the Artwork may be used, together with any written agreement signed by the Artist. If any part cannot be enforced, the rest still stands. Not enforcing a term at once never waives it. Headings are for reading only, and "including" always means "including, without limitation". The English text governs; a translation is for convenience only. This version is fixed for this Token and cannot change: a later version applies only to tokens registered with it.',
  ],
];

export const LICENCE_TEXT = [
  LICENCE_NAME,
  "",
  ...LICENCE_PREAMBLE.flatMap((paragraph) => [paragraph, ""]),
  ...LICENCE_CLAUSES.flatMap(([title, body], index) => [`${index + 1}. ${title}`, body, ""]),
].join("\n");

/** Which clause a title is (the text cites clauses 5, 6 and 7 by number). */
export const clauseNumberOf = (title: string) => LICENCE_CLAUSES.findIndex(([heading]) => heading === title) + 1;

/** The short statement written into a token's `rights` field; the data-mining reservation travels with it, machine-readable. */
export function rightsStatement(year: number) {
  return `© ${year} Hussain Marzooq. ${LICENCE_NAME}. Text and data mining reserved.`;
}

/** Where the licence is read (app/(site)/licence): on his own domain, since the link stays inside his photos' files, minted
 * ones for good. Always hussain.art, never SITE_URL. A new version is added there; one a token carries never leaves. */
export const LICENCE_PATH = "/licence";
export const LICENCE_LINK = `https://hussain.art${LICENCE_PATH}`;

/** The usage terms Media → Photo details starts from (Hussain, 2027-01-01: "so it will match the licence i use in nft .. or just
 * add refer to the licence with a link to it"). The licence speaks to an NFT's owner alone; to anyone else a photo gives
 * nothing. */
export const PHOTO_USAGE_TERMS = `All rights reserved, text and data mining included. If this photo is an NFT, its owner may use it under the ${LICENCE_NAME}: ${LICENCE_LINK}`;
