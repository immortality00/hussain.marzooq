import { isHttpUrl } from "@/lib/http-url";
import { profileLinkAddress, profileLinkRow } from "@/lib/profile-links";
import { DEFAULT_SEARCH_PROFILE, emailIsValid, phoneIsValid, type SearchProfile } from "@/lib/seo/search-profile";

// What Hussain's photos say about him in their hidden data, set once in Media → Photo details. Every photo uploaded in
// the admin is brought up to date with it (lib/photo-data/write-details.ts). Shared by the form, the save and the upload.

export const PHOTO_DETAIL_LABELS = {
  name: "Name",
  jobTitle: "Job title",
  copyright: "Copyright",
  usageTerms: "Usage terms",
  website: "Website",
  instagram: "Instagram",
  email: "Email",
  phone: "Phone",
  city: "City",
  country: "Country",
} as const;

export type PhotoDetailField = keyof typeof PHOTO_DETAIL_LABELS;
export type PhotoDetailValues = Record<PhotoDetailField, string>;
export type PhotoDetails = PhotoDetailValues & {
  /** What a field said before, newest first: how a photo still carrying it is known to be his, and how something he took
   * away leaves his photos too. */
  earlier: Partial<Record<PhotoDetailField, string[]>>;
  /** Null until the first save: until then uploads keep what they say. */
  updatedAt: string | null;
};

export const PHOTO_DETAIL_FIELDS = Object.keys(PHOTO_DETAIL_LABELS) as PhotoDetailField[];
const MAX_TEXT = 200;
const MAX_TERMS = 1000;
const MAX_EARLIER = 10;

const each = (value: (field: PhotoDetailField) => string) =>
  Object.fromEntries(PHOTO_DETAIL_FIELDS.map((field) => [field, value(field)])) as PhotoDetailValues;

export const NO_PHOTO_DETAILS: PhotoDetails = { ...each(() => ""), earlier: {}, updatedAt: null };

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

// One line of text: a line break or a control character in a photo's field shows as a box or cuts the text short.
const oneLine = (value: unknown) => (typeof value === "string" ? value.replace(/[\s\u0000-\u001f\u007f]+/g, " ").trim() : "");

function websiteOf(text: string): string | null {
  if (!text) return "";
  const address = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
  return isHttpUrl(address) && /\.[a-z]/i.test(new URL(address).hostname) ? address.replace(/\/$/, "") : null;
}

/** The details as stored, from what was typed, or why they are refused. */
export function photoDetailsForSave(input: unknown): Result<PhotoDetailValues> {
  const source = input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  const value = each((field) => oneLine(source[field]));
  for (const field of PHOTO_DETAIL_FIELDS) {
    const max = field === "usageTerms" ? MAX_TERMS : MAX_TEXT;
    if (value[field].length > max) return { ok: false, error: `${PHOTO_DETAIL_LABELS[field]} is over ${max} characters.` };
  }
  if (!value.name) return { ok: false, error: "Name is missing." };
  const website = websiteOf(value.website);
  if (website === null) return { ok: false, error: "Website isn't a web address." };
  const instagram = profileLinkAddress({ network: "instagram", value: value.instagram });
  if (instagram && "error" in instagram) return { ok: false, error: `Instagram: ${instagram.error}.` };
  if (!emailIsValid(value.email)) return { ok: false, error: "Email isn't a valid address." };
  if (!phoneIsValid(value.phone)) return { ok: false, error: "Phone isn't a valid number." };
  return { ok: true, value: { ...value, website, instagram: instagram ? profileLinkRow(instagram.address, false).value : "" } };
}

/** What each field said before, once `next` takes the place of `current`. */
export function earlierAfter(current: PhotoDetails, next: PhotoDetailValues): PhotoDetails["earlier"] {
  const earlier: PhotoDetails["earlier"] = {};
  for (const field of PHOTO_DETAIL_FIELDS) {
    const before = [current[field], ...(current.earlier[field] ?? [])].filter((text) => text && text !== next[field]);
    if (before.length) earlier[field] = [...new Set(before)].slice(0, MAX_EARLIER);
  }
  return earlier;
}

/** A stored record, read back field by field. */
export function storedPhotoDetails(doc: unknown, updatedAt: string | null): PhotoDetails {
  const source = doc && typeof doc === "object" ? (doc as Record<string, unknown>) : {};
  const before = source.earlier && typeof source.earlier === "object" ? (source.earlier as Record<string, unknown>) : {};
  const earlier: PhotoDetails["earlier"] = {};
  for (const field of PHOTO_DETAIL_FIELDS) {
    const texts = Array.isArray(before[field]) ? before[field].filter((text): text is string => typeof text === "string" && text !== "") : [];
    if (texts.length) earlier[field] = texts;
  }
  return { ...each((field) => oneLine(source[field])), earlier, updatedAt };
}

/** The form before the first save: what the site already says about him, and the usage terms and website it is given. Not his
 * phone number: in an NFT's file it would be public for good, so it is his to add. */
export function startingPhotoDetails(profile: SearchProfile, given: Pick<PhotoDetailValues, "website" | "usageTerms">): PhotoDetailValues {
  const instagram = profile.links.map((link) => profileLinkRow(link, false)).find(({ network }) => network === "instagram");
  const { name, jobTitle, email, city, country } = profile;
  return { name, jobTitle, copyright: name, ...given, instagram: instagram?.value ?? "", email, phone: "", city, country };
}

/** The addresses a photo gives for him: his website and his Instagram. */
export function photoAddresses({ website, instagram }: Pick<PhotoDetailValues, "website" | "instagram">): string[] {
  const profile = profileLinkAddress({ network: "instagram", value: instagram });
  return [website, profile && "address" in profile ? profile.address : ""].filter(Boolean);
}

/** The link in the usage terms, without the full stop or bracket after it. */
const linkIn = (usageTerms: string) => usageTerms.match(/https?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]]/i)?.[0] ?? "";

/** Where a photo's rights are explained, in the one field for it (Photoshop's "Copyright Info URL"): the link in its usage
 * terms, else his website; nothing, when it still says one he has since taken away; otherwise what it says. */
export function wantedRightsLink(details: PhotoDetails, says: string): { link: string; from: "usageTerms" | "website" } {
  const inTerms = linkIn(details.usageTerms);
  const before = [...(details.earlier.usageTerms ?? []).map(linkIn), ...(details.earlier.website ?? [])];
  return { link: inTerms || details.website || (before.includes(says) ? "" : says), from: inTerms ? "usageTerms" : "website" };
}

const squeezed = (text: string) => text.normalize("NFD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
// Names his photos and accounts have carried.
const HIS_NAMES = [DEFAULT_SEARCH_PROFILE.name, "hussain.art", "HM Visuals"];
const NO_NAME = /copyright|all rights reserved|\(c\)|©|\b\d{4}\b/gi;

/** Whether an author or a copyright line names him: by his name, website, email or Instagram, now or before. Blank, or
 * only "All rights reserved", names nobody, so it isn't someone else's either. */
export function namesHim(text: string, details: PhotoDetails): boolean {
  const said = squeezed(text.replace(NO_NAME, " "));
  if (!said) return true;
  const known = (["name", "website", "email", "instagram"] as const).flatMap((field) => [details[field], ...(details.earlier[field] ?? [])]);
  return [...HIS_NAMES, ...known].map((name) => squeezed(name.replace(/^https?:\/\/(www\.)?/i, ""))).some((name) => name.length > 4 && said.includes(name));
}

/** What a field of a photo should say: what is set; nothing, when it still says something he has since taken away;
 * otherwise what it says. */
export function wantedDetail(details: PhotoDetails, field: PhotoDetailField, says: string): string {
  return details[field] || (details.earlier[field]?.includes(says) ? "" : says);
}
