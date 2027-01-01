import type { Db } from "mongodb";
import { ObjectId } from "mongodb";
import { isRecord } from "@/app/api/_lib/common";
import { uniquePeopleIds } from "@/app/api/_lib/media";
import { parseMediaCreate } from "@/app/api/media/create/_lib/parse-create";
import { collectionReady } from "@/lib/nft/collection-settings";
import { isRegistrableUri, rawCidOf } from "@/lib/nft/ipfs-cid";
import { LICENCE_FILE_NAME, LICENCE_TEXT, LICENCE_VERSION } from "@/lib/nft/licences";
import { ipfsUri, MINT_FILE_KINDS, mintChoicesForSave, mintFileClaims, type MintRecord } from "@/lib/nft/mint-fields";
import { editionFromInput, registrationFor } from "@/lib/nft/registration";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { buildTzip21, tzip21Problems } from "@/lib/nft/tzip21";
import { SITE_EMAIL_DOMAIN } from "@/lib/site-emails";
import { workPath } from "@/lib/media-address";
import { workKindOf } from "@/lib/media-slug";
import { reserveDraftName } from "./media-names";
import { verifiedMintFiles } from "./nft-mint-files";
import { readCollectionSettings } from "./nft-collection";
import { moveDraft, type NftDraftDoc } from "./nft-drafts";
import { deletePinnedFor } from "./nft-pinned";
import { deletePinataFile, pinText } from "./pinata";
import { getTagNames } from "./public-media-tags";

// A token's metadata is final, so it never carries the address of whichever server built it (a dev server's localhost).
const PUBLIC_SITE = `https://${SITE_EMAIL_DOMAIN}`;

export type BuildResult =
  | { ok: true; draft: NftDraftDoc }
  | { ok: false; status: number; error: string };

const refuse = (status: number, error: string): BuildResult => ({ ok: false, status, error });

// Only people with a public profile can be named: a token's metadata can never be taken back.
async function publicPeopleNames(db: Db, peopleIds: string[]): Promise<string[]> {
  const ids = uniquePeopleIds(peopleIds).filter((id) => ObjectId.isValid(id));
  if (!ids.length) return [];
  const people = await db
    .collection("people_profiles")
    .find({ _id: { $in: ids.map((id) => new ObjectId(id)) }, isPublic: true, isPrivate: { $ne: true } })
    .project({ name: 1 })
    .toArray();
  return people.map((person) => (typeof person.name === "string" ? person.name.trim() : "")).filter(Boolean);
}

// Files pinned for this draft that the new record doesn't use (an earlier build's metadata, a replaced
// original). Pinata's Free plan holds 500 files. Never fails the build.
async function removeUnused(db: Db, draftId: string, keep: Set<string>) {
  try {
    await deletePinnedFor(db, draftId, keep);
  } catch (error) {
    console.error("[nft-metadata] could not remove unused files", error instanceof Error ? error.message : error);
  }
}

const fileNameOf = (title: string) =>
  `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "artwork"}-metadata.json`;

/** Checks everything again, pins the licence and the metadata, and stores the build on the draft. */
export async function buildDraftMetadata(db: Db, draft: NftDraftDoc, body: Record<string, unknown>): Promise<BuildResult> {
  const settings = await readCollectionSettings(db);
  if (!collectionReady(settings)) return refuse(409, "Set the collection's prices on the Collections page first.");

  const parsed = parseMediaCreate(isRecord(body.media) ? body.media : {}, { siteMinted: true });
  if (!parsed.ok) return refuse(parsed.status, parsed.error);
  const media = parsed.input;
  if (!media.categories.includes("nft") || !media.asset) return refuse(400, "A minted artwork is an NFT with an uploaded file.");

  const now = new Date();
  const edition = editionFromInput(body.edition, now);
  if (!edition.ok) return refuse(400, edition.error);
  const choices = mintChoicesForSave(body.choices, edition.value.type === "1/1");
  if (!choices.ok) return refuse(400, choices.error);
  const { registration, fields } = registrationFor(edition.value, choices.value, settings);

  const claims = mintFileClaims(body.files);
  if (!claims.ok) return refuse(400, claims.error);
  const draftId = String(draft._id);
  const files = await verifiedMintFiles(db, draftId, claims.value);
  if (typeof files === "string") return refuse(400, files);

  // The artwork's own address, reserved now: the metadata links to it and the save gives it to the artwork.
  const kind = workKindOf({ type: media.asset.type ?? media.type, categories: media.categories });
  const name = await reserveDraftName(db, draft._id, media.title, kind);

  const licence = await pinText({
    name: LICENCE_FILE_NAME,
    text: LICENCE_TEXT,
    mimeType: "text/plain",
    keyvalues: { kind: "licence", version: LICENCE_VERSION },
  });
  if (licence.cid !== (await rawCidOf(LICENCE_TEXT))) return refuse(502, "Pinata stored the licence under an unexpected address.");

  // What the artwork's own page shows of it: the token says the same, word for word.
  const tagNames = await getTagNames();
  const onSite = { title: media.title, description: media.description, tags: media.tags.flatMap((slug) => tagNames[slug] ?? []) };

  const metadata = buildTzip21({
    artwork: {
      ...onSite,
      year: media.year,
      location: media.mediaLocation.location ?? "",
      event: media.event,
      people: fields.showPeople ? await publicPeopleNames(db, media.peopleIds) : [],
      edition: edition.value,
    },
    fields,
    files,
    licenceUri: ipfsUri(licence.cid),
    contracts: TEZOS_CONTRACTS,
    artworkUrl: `${PUBLIC_SITE}${workPath("nft", name)}`,
    now,
  });
  const problems = tzip21Problems(metadata, TEZOS_CONTRACTS.payout, onSite);
  if (problems.length) return refuse(500, `The metadata did not pass its check: ${problems.join("; ")}.`);

  const text = JSON.stringify(metadata, null, 2);
  const pinned = await pinText({ name: fileNameOf(media.title), text, mimeType: "application/json", keyvalues: { draft: draftId, kind: "metadata" } });
  const metadataUri = ipfsUri(pinned.cid);
  if (pinned.cid !== (await rawCidOf(text)) || !isRegistrableUri(metadataUri)) {
    await deletePinataFile(pinned.id).catch(() => undefined);
    return refuse(502, "Pinata stored the metadata under an address the contract won't accept. Nothing was minted.");
  }

  const mint: MintRecord = {
    ...fields,
    chain: "tezos",
    network: TEZOS_CONTRACTS.network,
    edition: edition.value,
    name: onSite.title,
    description: onSite.description,
    tags: onSite.tags,
    files,
    metadataId: pinned.id,
    metadataUri,
    licenceUri: ipfsUri(licence.cid),
    licenceVersion: LICENCE_VERSION,
    builtAt: now.toISOString(),
  };

  const built = await moveDraft(db, draft._id, ["open", "built"], { state: "built", title: media.title, media, mint, registration });
  if (!built) {
    await deletePinataFile(pinned.id).catch(() => undefined);
    return refuse(409, "This mint moved on in another tab. Nothing was changed.");
  }
  await removeUnused(db, draftId, new Set([pinned.id, ...MINT_FILE_KINDS.map((kind) => files[kind].id)]));
  return { ok: true, draft: built };
}
