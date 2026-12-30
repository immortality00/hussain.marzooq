// What the two domains must look like, for the watch's checks every 10 minutes (lib/server/watch/domains.ts).
// Constants in code, like the contract addresses: a new registrar, name server or mail record is a code change.
// Read from the registries (RDAP), Netlify DNS (through Cloudflare and Google) and the live site on 2026-12-02.
// Runtime-agnostic: the comparisons are tested in test/watch-domains.test.ts.

export type RegistryExpectation = {
  domain: string;
  /** The registry's RDAP record of the domain. */
  rdap: string;
  /** IANA's number for the registrar. */
  registrarId: string;
  registrar: string;
  /** What stops when the domain does, as a message says it. */
  carries: string;
  nameServers: string[];
};

export const REGISTRY: RegistryExpectation[] = [
  {
    domain: "hussain.art",
    rdap: "https://rdap.centralnic.com/art/domain/hussain.art",
    registrarId: "303",
    registrar: "get.art",
    carries: "your site and your email",
    nameServers: ["dns1.p04.nsone.net", "dns2.p04.nsone.net", "dns3.p04.nsone.net", "dns4.p04.nsone.net"],
  },
  {
    domain: "hussain-marzooq.com",
    rdap: "https://rdap.verisign.com/com/v1/domain/hussain-marzooq.com",
    registrarId: "625",
    registrar: "Name.com",
    carries: "old links to your site",
    nameServers: ["dns1.p05.nsone.net", "dns2.p05.nsone.net", "dns3.p05.nsone.net", "dns4.p05.nsone.net"],
  },
];

/** The registrar's lock: without it, a domain can be moved to another registrar. */
export const TRANSFER_LOCK = "client transfer prohibited";
export const RENEW_WITHIN_DAYS = 30;

export type DnsType = "NS" | "MX" | "TXT" | "CNAME";
export const DNS_TYPE_CODES: Record<DnsType, number> = { NS: 2, CNAME: 5, MX: 15, TXT: 16 };

/** `what`: the record in his words, one thing or several (`plural`); `matters`: what goes wrong while it isn't right. */
export type DnsExpectation = { name: string; type: DnsType; values: string[]; what: string; plural?: true; matters: string };

const SITE_MAIL = "Your alerts and your visitors' emails may land in Junk or be refused.";
const BLOG_MAIL = "New post emails may land in Junk or be refused.";

/** Every record a change of would move the site or its mail; exact sets, in the form `normalizeDnsValue` gives. */
export const DNS_RECORDS: DnsExpectation[] = [
  { name: "hussain.art", type: "NS", values: REGISTRY[0]!.nameServers, what: "hussain.art's name server list", matters: "Your site and your email depend on it." },
  { name: "hussain-marzooq.com", type: "NS", values: REGISTRY[1]!.nameServers, what: "hussain-marzooq.com's name server list", matters: "Old links to your site depend on it." },
  {
    name: "hussain.art",
    type: "MX",
    values: ["10 mx01.mail.icloud.com", "10 mx02.mail.icloud.com"],
    what: "hussain.art's mail servers",
    plural: true,
    matters: "Mail to your @hussain.art addresses may not reach you.",
  },
  {
    name: "hussain.art",
    type: "TXT",
    values: [
      "v=spf1 include:icloud.com ~all",
      "apple-domain=2pEN20UoFducDykc",
      "google-site-verification=mkSg4LFbT2VXCR1FSmBUIKSiJ4_5_8-qGssAgcRz82Q",
    ],
    what: "hussain.art's text records",
    plural: true,
    matters: "They show that your email is really yours, and that Apple and Google can trust the domain.",
  },
  {
    name: "sig1._domainkey.hussain.art",
    type: "CNAME",
    values: ["sig1.dkim.hussain.art.at.icloudmailadmin.com"],
    what: "the signature of your iCloud mail",
    matters: "Mail you send from @hussain.art may land in Junk.",
  },
  {
    name: "resend._domainkey.hussain.art",
    type: "TXT",
    values: [
      "p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDU9GAie1tGMoEqAU7lX7rHBeTw1sa3J3SEh5nIh6ey/NtdNLnS9wRkhVy5kQ74uErjXdMR+Z5Bg8xdtoeFRwD/DyxL7UxyDN2853PMtVyVpUVQ4dnCLXetFdPU6uREpqfdzQUf9h0zb2uN6ZWNf5yruJL52/h0dWFzf7ZZJ7DzpwIDAQAB",
    ],
    what: "the signature of your site's emails",
    matters: SITE_MAIL,
  },
  { name: "send.hussain.art", type: "CNAME", values: ["send.forge.rmta.net"], what: "a return address of your site's emails", matters: SITE_MAIL },
  { name: "rsend.hussain.art", type: "CNAME", values: ["rsend.forge.rmta.net"], what: "a return address of your site's emails", matters: SITE_MAIL },
  { name: "_dmarc.hussain.art", type: "TXT", values: ["v=DMARC1; p=quarantine;"], what: "the rule against fake hussain.art mail", matters: "Others could send mail that looks like yours." },
  {
    name: "resend._domainkey.news.hussain.art",
    type: "TXT",
    values: [
      "p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQCbSlnRpMx9Td5v/aJORWys1u7HgXLQ2Zsl0HsmDXuewf1QI8Z6vdRUJ86nHsKJW3H8xw/tLXXCmW7UOBv4HU4jEmUf1gxpYOmWO4mh2EJDxvFbrZ5NooHLiv2//kxJJYMnqFCQyQbiCxtnKJbkjccZmopS/kisAAw/WTTvaSufAwIDAQAB",
    ],
    what: "the signature of your blog emails",
    matters: BLOG_MAIL,
  },
  { name: "send.news.hussain.art", type: "MX", values: ["10 feedback-smtp.us-east-1.amazonses.com"], what: "a return address of your blog emails", matters: BLOG_MAIL },
  { name: "send.news.hussain.art", type: "TXT", values: ["v=spf1 include:amazonses.com ~all"], what: "the sender list of your blog emails", matters: BLOG_MAIL },
  { name: "rsend.news.hussain.art", type: "CNAME", values: ["send.forge.rmta.net"], what: "a return address of your blog emails", matters: BLOG_MAIL },
  { name: "_dmarc.news.hussain.art", type: "TXT", values: ["v=DMARC1; p=quarantine;"], what: "the rule against fake blog emails", matters: "Others could send mail that looks like your blog's." },
  {
    name: "hussain-marzooq.com",
    type: "TXT",
    values: ["google-site-verification=ieobnIn5cjkxYKmYJL_ZqRVja9GWTeEZgZFOGVzKKBU"],
    what: "Google's record of hussain-marzooq.com",
    matters: "Google may stop seeing your old domain as yours.",
  },
];

/**
 * The addresses visitors use, asked with HEAD (no body). hussain.art is checked on a file the CDN serves itself, so the
 * check never wakes the site's server; the others are Netlify's own redirects.
 */
type SiteCheck = {
  url: string;
  status: number;
  location?: string;
  what: string;
  /** What goes wrong without it and what is true again, where it isn't "visitors land on hussain.art". */
  words?: { broken: string; solved: string };
};

export const SITE_CHECKS: SiteCheck[] = [
  { url: "https://hussain.art/brand/icon-192.png", status: 200, what: "hussain.art" },
  { url: "https://www.hussain.art/", status: 301, location: "https://hussain.art/", what: "www.hussain.art" },
  {
    url: "https://play.hussain.art/",
    status: 301,
    location: "https://hussain.art/",
    what: "play.hussain.art",
    words: {
      broken: "Your interactive artworks play from this address. Until it works, visitors see their cover instead.",
      solved: "Your interactive artworks play on your site.",
    },
  },
  { url: "https://hussain-marzooq.com/", status: 301, location: "https://hussain.art/", what: "hussain-marzooq.com" },
  { url: "https://www.hussain-marzooq.com/", status: 301, location: "https://hussain.art/", what: "www.hussain-marzooq.com" },
];

/** One Let's Encrypt certificate covers all four names; Netlify renews it about 30 days before it ends. */
export const CERTIFICATE = {
  host: "hussain.art",
  names: ["hussain.art", "*.hussain.art", "hussain-marzooq.com", "*.hussain-marzooq.com"],
  renewWithinDays: 14,
};

/**
 * One DNS answer in a comparable form: names lowercase without the final dot; a TXT record as its text (Cloudflare
 * sends it quoted, a long one split into quoted parts; Google sends it plain).
 */
export function normalizeDnsValue(type: DnsType, data: string): string {
  if (type === "TXT") {
    const parts = [...data.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((match) => match[1]!.replace(/\\(.)/g, "$1"));
    return data.trimStart().startsWith('"') && parts.length ? parts.join("") : data;
  }
  return data.trim().toLowerCase().replace(/\.$/, "");
}

export function sameRecords(expected: string[], found: string[]): boolean {
  const a = [...new Set(expected)].sort();
  const b = [...new Set(found)].sort();
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

export type RdapFacts = { nameServers: string[]; registrarId: string | null; statuses: string[]; expires: string | null };

/** What the watch reads from an RDAP domain record (RFC 9083). */
export function rdapFacts(body: unknown): RdapFacts {
  const root = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const list = (value: unknown) => (Array.isArray(value) ? (value as Record<string, unknown>[]) : []);
  const nameServers = list(root.nameservers)
    .map((server) => (typeof server?.ldhName === "string" ? server.ldhName.toLowerCase().replace(/\.$/, "") : ""))
    .filter(Boolean);
  const registrar = list(root.entities).find((entity) => Array.isArray(entity?.roles) && (entity.roles as unknown[]).includes("registrar"));
  const id = list(registrar?.publicIds).find((entry) => entry?.type === "IANA Registrar ID")?.identifier;
  const statuses = (Array.isArray(root.status) ? root.status : []).filter((status): status is string => typeof status === "string");
  const expiry = list(root.events).find((event) => event?.eventAction === "expiration")?.eventDate;
  return {
    nameServers,
    registrarId: typeof id === "string" ? id : null,
    statuses: statuses.map((status) => status.toLowerCase()),
    expires: typeof expiry === "string" ? expiry : null,
  };
}
