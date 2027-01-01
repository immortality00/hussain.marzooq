// What the admin chooses before an artwork is registered on Tezos, and the files pinned for it.
// Shared by the editor (as-you-type checks) and the metadata route (the real gate).

export const ROYALTY_DEFAULT_PERCENT = 10;
export const ROYALTY_MAX_PERCENT = 25;
export const MUTEZ_PER_TEZ = 1_000_000;
/** "Free" = the smallest floor and price the collection accepts (it refuses 0: FLOOR_ZERO). */
export const FREE_MUTEZ = 1;
const MAX_TEZ = 1_000_000_000;

export const MINT_FILE_KINDS = ["artifact", "display", "thumbnail"] as const;
export type MintFileKind = (typeof MINT_FILE_KINDS)[number];

export const DISPLAY_LONG_EDGE = 2048;
export const THUMBNAIL_LONG_EDGE = 350;

const MB = 1024 * 1024;

/** What each upload link allows. Over 100 MB needs Pinata's resumable upload, which is not built yet. */
export const MINT_FILE_RULES: Record<MintFileKind, { maxBytes: number; mimeTypes: string[] }> = {
  artifact: {
    maxBytes: 100 * MB,
    mimeTypes: ["image/jpeg", "image/png", "image/webp", "image/tiff", "image/gif", "video/mp4", "video/quicktime"],
  },
  display: { maxBytes: 10 * MB, mimeTypes: ["image/jpeg"] },
  thumbnail: { maxBytes: MB, mimeTypes: ["image/jpeg"] },
};

/** An interactive artwork: a folder holding its page and its cover, as objkt and Teia play it. */
export const FOLDER_MIME = "application/x-directory";
/** Both files go through the site's server, which takes requests of up to 4.5 MB. */
export const FOLDER_MAX_BYTES = 4 * MB;
export const FOLDER_PAGE = "index.html";
export const FOLDER_COVERS: Record<string, string> = { "cover.jpg": "image/jpeg", "cover.png": "image/png" };

export type MintFile = {
  id: string;
  cid: string;
  mimeType: string;
  size: number;
  /** Null for an interactive artwork: it takes the size of whatever shows it. */
  width: number | null;
  height: number | null;
  name: string;
};

export type MintFiles = Record<MintFileKind, MintFile>;

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/tiff": "tiff",
  "image/gif": "gif",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
};

/** What a token's metadata calls each of its files. Never the name the original has on Hussain's Mac: it would be public, for good. */
export function mintFileName(kind: MintFileKind, mimeType: string): string {
  const extension = EXTENSIONS[mimeType];
  return extension ? `${kind}.${extension}` : kind;
}

/** The admin's choices for one artwork. */
export type MintChoices = { royaltyPercent: number; showPeople: boolean; free: boolean; commercial: boolean };

/** What was written into the registration and the metadata (floors from the collection's settings). */
export type MintFields = {
  floorMutez: number;
  royaltyPercent: number;
  /** Null = commercial rights are never offered for this artwork. Only a single-copy artwork can carry one. */
  commercialFloorMutez: number | null;
  showPeople: boolean;
  free: boolean;
};

export type MintEdition = { type: "1/1" } | { type: "limited"; total: number } | { type: "open"; until: string };

export type MintRecord = MintFields & {
  chain: "tezos";
  network: string;
  edition: MintEdition;
  /** The token's own words, as marketplaces show them: final, whatever the site says later. */
  name: string;
  description: string;
  /** Missing on a record from before 2027-01-01, whose words aren't the token's until read from the chain (keepTokenWords). */
  tags?: string[];
  files: MintFiles;
  metadataId: string;
  metadataUri: string;
  licenceUri: string;
  licenceVersion: string;
  builtAt: string;
};

export const isMintFileKind = (value: unknown): value is MintFileKind =>
  typeof value === "string" && (MINT_FILE_KINDS as readonly string[]).includes(value);

// A base32 CIDv1 (raw or dag-pb): every file Pinata pins with cid_version v1.
const CID_V1 = /^baf[a-z2-7]{50,100}$/;
export const isCidV1 = (value: unknown): value is string => typeof value === "string" && CID_V1.test(value);
export const ipfsUri = (cid: string) => `ipfs://${cid}`;

const PINATA_FILE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isPinataFileId = (value: unknown): value is string =>
  typeof value === "string" && PINATA_FILE_ID.test(value);

/** "2.5" → 2500000. Exact: no floating point, at most six decimals. Null for anything else. */
export function tezToMutez(value: unknown): number | null {
  const text = typeof value === "number" ? String(value) : typeof value === "string" ? value.trim() : "";
  const match = /^(\d{1,10})(?:\.(\d{1,6}))?$/.exec(text);
  if (!match) return null;
  const whole = Number(match[1]);
  if (whole > MAX_TEZ) return null;
  return whole * MUTEZ_PER_TEZ + Number((match[2] ?? "").padEnd(6, "0"));
}

/** A royalty as the metadata and objkt's listings write it: shares per 10,000 of the price (10% is "1000"). */
export const royaltyShare = (percent: number) => String(Math.round(percent * 100));

export function mutezToTez(mutez: number): string {
  const whole = Math.floor(mutez / MUTEZ_PER_TEZ);
  const rest = String(mutez % MUTEZ_PER_TEZ).padStart(6, "0").replace(/0+$/, "");
  return rest ? `${whole}.${rest}` : String(whole);
}

/** 0 to 25, at most two decimals, or null. */
export function royaltyPercentOf(value: unknown): number | null {
  const text = typeof value === "number" ? String(value) : typeof value === "string" ? value.trim() : "";
  if (!/^\d{1,2}(?:\.\d{1,2})?$/.test(text)) return null;
  const percent = Number(text);
  return percent <= ROYALTY_MAX_PERCENT ? percent : null;
}

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

/** The admin's choices as the server stores them, or the reason they are refused. */
export function mintChoicesForSave(input: unknown, singleCopy: boolean): Result<MintChoices> {
  const source = input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : {};

  const royaltyPercent = royaltyPercentOf(source.royalty);
  if (royaltyPercent === null) {
    return { ok: false, error: `Royalty: use a number from 0 to ${ROYALTY_MAX_PERCENT}, up to two decimals.` };
  }
  for (const key of ["showPeople", "free", "commercial"] as const) {
    if (typeof source[key] !== "boolean") return { ok: false, error: "Send every mint choice as on or off." };
  }
  if (source.commercial === true && !singleCopy) {
    return { ok: false, error: "Commercial rights are for single-copy artworks only." };
  }
  return {
    ok: true,
    value: {
      royaltyPercent,
      showPeople: source.showPeople === true,
      free: source.free === true,
      commercial: source.commercial === true,
    },
  };
}

const dimension = (value: unknown) =>
  typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 100_000 ? value : null;

export type MintFileClaim = { id: string; width: number | null; height: number | null; size: number | null; folder?: true };

/** The three files the browser says it pinned: ids and pixel sizes only. Everything else is read from Pinata. The
 * original may be a folder (an interactive artwork), which has no pixel size. */
export function mintFileClaims(input: unknown): Result<Record<MintFileKind, MintFileClaim>> {
  const source = input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  const claims = {} as Record<MintFileKind, MintFileClaim>;
  for (const kind of MINT_FILE_KINDS) {
    const entry = source[kind];
    const file = entry && typeof entry === "object" ? (entry as Record<string, unknown>) : {};
    if (kind === "artifact" && file.folder === true && isPinataFileId(file.id)) {
      claims[kind] = { id: file.id, width: null, height: null, size: null, folder: true };
      continue;
    }
    const width = dimension(file.width);
    const height = dimension(file.height);
    if (!isPinataFileId(file.id) || width === null || height === null) {
      return { ok: false, error: `The ${kind} file is missing or not valid.` };
    }
    const size = typeof file.size === "number" && Number.isInteger(file.size) && file.size > 0 ? file.size : null;
    claims[kind] = { id: file.id, width, height, size };
  }
  return { ok: true, value: claims };
}

// Pinata reports a large file a little bigger than it is (IPFS splits it into blocks and counts their wrapping).
// The browser knows the exact size, so its number is used when it is at most 1% + 1 KB under Pinata's.
const isCountedSize = (reported: number, claimed: number) => claimed <= reported && reported - claimed <= reported * 0.01 + 1024;

export function exactFileSize(reported: number, claimed: number | null): number {
  return claimed !== null && isCountedSize(reported, claimed) ? claimed : reported;
}

/** Whether a record's size can be that of the file the browser sent. */
export const couldBeFile = (reported: number, claimed: number | null) =>
  claimed === null || claimed === reported || isCountedSize(reported, claimed);

/** Reads a stored record back; a broken one reads as "not built". */
export function storedMintRecord(value: unknown): MintRecord | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Partial<MintRecord>;
  if (typeof record.metadataUri !== "string" || !record.files || typeof record.floorMutez !== "number") return null;
  return JSON.parse(JSON.stringify(record)) as MintRecord;
}
