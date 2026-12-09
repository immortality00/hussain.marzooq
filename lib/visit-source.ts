import { countedPath } from "@/lib/analytics-path";

// Where an inquiry came from (LEAD1): the site that linked to the visit's first page (its name only), that first
// page, the link's campaign tags and the visitor's own answer. Recorded in the browser tab on the first page of a
// visit, sent with the inquiry, checked again by the server. No AI tool is named here: ChatGPT mostly arrives with
// `utm_source=chatgpt.com` and no referrer, the others as their own host or not at all — the host is shown as it came.

export const FOUND_VIA = [
  { value: "google", label: "Google" },
  { value: "instagram", label: "Instagram" },
  { value: "ai", label: "ChatGPT or another AI assistant" },
  { value: "referral", label: "A friend or a client" },
  { value: "other", label: "Other" },
] as const;

export type FoundVia = (typeof FOUND_VIA)[number]["value"];

export type VisitSource = {
  referrerHost: string | null;
  landingPath: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
};

export type InquirySource = VisitSource & { foundVia: FoundVia | null };

/** The site's own addresses: arriving from one of them is not a source. */
export const OWN_HOSTS = ["hussain.art", "www.hussain.art", "hussain-marzooq.com", "www.hussain-marzooq.com"];

export const SOURCE_TEXT_MAX = 120;

const HOSTNAME = /^(?=.{1,120}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g;

/** Plain text, one line, at most 120 characters; empty → null. */
export function sourceText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(CONTROL, " ").replace(/\s+/g, " ").trim().slice(0, SOURCE_TEXT_MAX).trim();
  return text || null;
}

export function isHostname(value: string): boolean {
  return HOSTNAME.test(value);
}

/** The host of a web address, lowercase; null for anything that is not an http(s) address with a real host. */
export function hostOf(address: string): string | null {
  try {
    const url = new URL(address);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    const host = url.hostname.toLowerCase();
    return isHostname(host) ? host : null;
  } catch {
    return null;
  }
}

/** A page path on this site: starts with one `/`, no query or fragment, a gallery key cut out. */
export function landingPathOf(value: unknown): string | null {
  const text = sourceText(value);
  if (!text || !text.startsWith("/") || text.startsWith("//") || text.includes("\\")) return null;
  const path = countedPath(text.split(/[?#]/)[0]);
  return path.slice(0, SOURCE_TEXT_MAX) || null;
}

/** What the first page of a visit says about where it came from. */
export function captureVisit({ referrer, href, ownHosts }: { referrer: string; href: string; ownHosts: string[] }): VisitSource {
  const own = new Set(ownHosts.map((host) => host.toLowerCase()));
  const referrerHost = referrer ? hostOf(referrer) : null;
  let url: URL | null = null;
  try {
    url = new URL(href);
  } catch {
    url = null;
  }
  const tag = (name: string) => sourceText(url?.searchParams.get(name) ?? null);
  return {
    referrerHost: referrerHost && !own.has(referrerHost) ? referrerHost : null,
    landingPath: url ? landingPathOf(url.pathname) : null,
    utmSource: tag("utm_source"),
    utmMedium: tag("utm_medium"),
    utmCampaign: tag("utm_campaign"),
  };
}

function foundViaOf(value: unknown): FoundVia | null {
  return FOUND_VIA.find((option) => option.value === value)?.value ?? null;
}

export function foundViaLabel(value: FoundVia | null): string | null {
  return FOUND_VIA.find((option) => option.value === value)?.label ?? null;
}

/**
 * The source as stored and shown: each value checked again (a visitor's browser sends it), anything that does not fit
 * dropped — never a reason to refuse the inquiry. Null when nothing is left. Reads stored records the same way.
 */
export function inquirySourceOf(value: unknown): InquirySource | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const host = sourceText(record.referrerHost)?.toLowerCase() ?? null;
  const source: InquirySource = {
    referrerHost: host && isHostname(host) ? host : null,
    landingPath: landingPathOf(record.landingPath),
    utmSource: sourceText(record.utmSource),
    utmMedium: sourceText(record.utmMedium),
    utmCampaign: sourceText(record.utmCampaign),
    foundVia: foundViaOf(record.foundVia),
  };
  return Object.values(source).some(Boolean) ? source : null;
}

/** Where the visit came from in a few words: the referring site, else the link's `utm_source`. */
function cameFrom(source: InquirySource): string | null {
  const { referrerHost, utmSource } = source;
  if (referrerHost && utmSource && utmSource.toLowerCase() !== referrerHost) return `${referrerHost} (${utmSource})`;
  return referrerHost ?? utmSource;
}

/** One line for the inquiry's row and its alerts: "From chatgpt.com · Said: ChatGPT or another AI assistant". */
export function sourceLine(source: InquirySource | null): string {
  if (!source) return "";
  const from = cameFrom(source);
  const answer = foundViaLabel(source.foundVia);
  const line = [
    from ? `From ${from}` : null,
    source.utmCampaign ? `campaign ${source.utmCampaign}` : null,
    answer ? `Said: ${answer}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return line.charAt(0).toUpperCase() + line.slice(1);
}

/** The opened inquiry's rows: Came from / First page / Campaign / Their answer, each only with a value. */
export function sourceDetails(source: InquirySource | null): { label: string; value: string }[] {
  if (!source) return [];
  const campaign = [source.utmCampaign, source.utmMedium].filter(Boolean).join(" · ");
  return [
    { label: "Came from", value: cameFrom(source) ?? "" },
    { label: "First page", value: source.landingPath ?? "" },
    { label: "Campaign", value: campaign },
    { label: "Their answer", value: foundViaLabel(source.foundVia) ?? "" },
  ].filter((row) => row.value);
}
