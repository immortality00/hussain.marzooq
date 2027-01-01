import { ARTIST_STATEMENT, LICENCE_NAME, rightsStatement } from "./licences";
import { FOLDER_MIME, ipfsUri, isCidV1, MINT_FILE_KINDS, royaltyShare, type MintFields, type MintFile, type MintFiles } from "./mint-fields";
import { isContractAddress, isWalletAddress, TOKEN_SYMBOL, type TezosContracts } from "./tezos-contracts";

// A token's metadata in the TZIP-21 format, as objkt and TzKT read it. Final once registered:
// nothing in it can be changed later, so it holds only what will stay true.

export type ArtworkEdition =
  | { type: "1/1" }
  | { type: "limited"; total: number }
  | { type: "open"; until: string };

export type ArtworkDetails = {
  title: string;
  description: string;
  /** By name, as he wrote them in Tags ("Fine Art"), never the web-address form ("fine-art"). */
  tags: string[];
  year: number | null;
  location: string;
  event: string;
  people: string[];
  edition: ArtworkEdition;
};

export type Tzip21 = Record<string, unknown>;

const editionLabel = (edition: ArtworkEdition) =>
  edition.type === "1/1"
    ? "1/1"
    : edition.type === "limited"
      ? `Edition of ${edition.total}`
      : "Open edition";

export { royaltyShare };

// The rights line's year: the artwork's own, as Hussain typed it, else the year it is in Dubai as he mints. The first
// mainnet token, minted on 1 January 2027 at 00:01, says 2026 for good: it was still 2026 in UTC.
const DUBAI_YEAR = new Intl.DateTimeFormat("en", { year: "numeric", timeZone: "Asia/Dubai" });
const rightsYear = (artwork: ArtworkDetails, now: Date) => artwork.year || Number(DUBAI_YEAR.format(now));

/** A picture's or a film's size in pixels; an interactive artwork has none, as every one on objkt. */
const dimensionsOf = ({ width, height }: MintFile) =>
  width === null || height === null ? {} : { dimensions: { value: `${width}x${height}`, unit: "px" } };

export function buildTzip21(input: {
  artwork: ArtworkDetails;
  fields: MintFields;
  files: MintFiles;
  licenceUri: string;
  contracts: TezosContracts;
  /** The artwork's own page on the site (DL1), which shows whether its commercial rights were bought. */
  artworkUrl: string;
  now: Date;
}): Tzip21 {
  const { artwork, fields, files, contracts } = input;

  const attributes: { name: string; value: string }[] = [{ name: "Edition", value: editionLabel(artwork.edition) }];
  if (artwork.year) attributes.push({ name: "Year", value: String(artwork.year) });
  if (artwork.location) attributes.push({ name: "Location", value: artwork.location });
  if (artwork.event) attributes.push({ name: "Event", value: artwork.event });
  if (fields.showPeople && artwork.people.length) {
    attributes.push({ name: "People", value: artwork.people.join(", ") });
  }
  attributes.push({ name: "Licence", value: LICENCE_NAME });
  if (fields.commercialFloorMutez !== null) {
    attributes.push({
      name: "Commercial rights",
      value: `When bought, they are recorded on-chain and travel with the token. Check ${input.artworkUrl}`,
    });
  }

  // The description is what Hussain wrote for the artwork on the site, word for word, and nothing else: marketplaces and
  // wallets show it as the artwork's own (2027-01-01: "what i write in the description in the website is what should be
  // visible everywhere else"). His statement is for those who read the metadata itself: a line of its own, the file's first.
  const metadata: Tzip21 = {
    artistStatement: ARTIST_STATEMENT,
    name: artwork.title,
    ...(artwork.description ? { description: artwork.description } : {}),
    artifactUri: ipfsUri(files.artifact.cid),
    displayUri: ipfsUri(files.display.cid),
    thumbnailUri: ipfsUri(files.thumbnail.cid),
    formats: MINT_FILE_KINDS.map((kind) => ({
      uri: ipfsUri(files[kind].cid),
      mimeType: files[kind].mimeType,
      fileSize: files[kind].size,
      fileName: files[kind].name,
      ...dimensionsOf(files[kind]),
    })),
    creators: [contracts.creator],
    minter: contracts.creator,
    publishers: ["Hussain.Art"],
    decimals: 0,
    isBooleanAmount: artwork.edition.type === "1/1",
    shouldPreferSymbol: false,
    symbol: TOKEN_SYMBOL,
    date: input.now.toISOString(),
    tags: artwork.tags,
    language: "en",
    attributes,
    rights: rightsStatement(rightsYear(artwork, input.now)),
    rightsUri: input.licenceUri,
    royalties: { decimals: "4", shares: { [contracts.payout]: royaltyShare(fields.royaltyPercent) } },
  };

  return metadata;
}

const isIpfsUri = (value: unknown) => typeof value === "string" && value.startsWith("ipfs://") && isCidV1(value.slice(7));
const isText = (value: unknown) => typeof value === "string" && value.trim().length > 0;

/** Everything wrong with a metadata object, in words. Empty = it passes. Run before anything is pinned. `onSite`: the
 * title, description and tags the artwork will show on the site; the token has to say exactly the same, for good. */
export function tzip21Problems(
  metadata: Tzip21,
  payout: string,
  onSite: Pick<ArtworkDetails, "title" | "description" | "tags">
): string[] {
  const problems: string[] = [];
  const need = (ok: boolean, text: string) => {
    if (!ok) problems.push(text);
  };

  need(isText(metadata.name), "name is missing");
  need(metadata.name === onSite.title, "the name isn't the artwork's title on the site");
  need((metadata.description ?? "") === onSite.description, "the description isn't the one on the site");
  for (const key of ["artifactUri", "displayUri", "thumbnailUri", "rightsUri"]) {
    need(isIpfsUri(metadata[key]), `${key} is not an ipfs:// link to a CIDv1`);
  }
  need(metadata.decimals === 0, "decimals must be 0");
  need(typeof metadata.isBooleanAmount === "boolean", "isBooleanAmount is missing");
  need(isText(metadata.symbol), "symbol is missing");
  need(isText(metadata.rights), "rights is missing");
  need(typeof metadata.date === "string" && !Number.isNaN(Date.parse(metadata.date)), "date is not a date");
  need(
    Array.isArray(metadata.creators) && metadata.creators.length > 0 && metadata.creators.every((c) => isWalletAddress(String(c))),
    "creators must be wallet addresses"
  );
  need(Array.isArray(metadata.tags) && metadata.tags.every(isText), "tags must be text");
  need(JSON.stringify(metadata.tags) === JSON.stringify(onSite.tags), "the tags aren't the ones on the site");

  const formats = Array.isArray(metadata.formats) ? (metadata.formats as Record<string, unknown>[]) : [];
  need(formats.length === 3, "formats must list the three files");
  for (const format of formats) {
    const dimensions = format.dimensions as { value?: unknown; unit?: unknown } | undefined;
    const interactive = format.mimeType === FOLDER_MIME && format.uri === metadata.artifactUri;
    need(
      isIpfsUri(format.uri) &&
        isText(format.mimeType) &&
        typeof format.fileSize === "number" &&
        format.fileSize > 0 &&
        (interactive
          ? dimensions === undefined
          : typeof dimensions?.value === "string" && /^\d+x\d+$/.test(dimensions.value) && dimensions.unit === "px"),
      "a format entry is incomplete"
    );
  }
  for (const key of ["artifactUri", "displayUri", "thumbnailUri"]) {
    need(formats.some((format) => format.uri === metadata[key]), `${key} has no format entry`);
  }

  const royalties = metadata.royalties as { decimals?: unknown; shares?: Record<string, unknown> } | undefined;
  const shares = royalties?.shares && typeof royalties.shares === "object" ? Object.entries(royalties.shares) : [];
  need(royalties?.decimals === "4", "royalties.decimals must be \"4\"");
  need(
    shares.length === 1 && shares[0][0] === payout && isContractAddress(payout),
    "the royalty must go to the payout contract only"
  );
  need(
    shares.length === 1 && /^\d+$/.test(String(shares[0][1])) && Number(shares[0][1]) <= 2500,
    "the royalty share must be 0 to 25%"
  );

  return problems;
}
