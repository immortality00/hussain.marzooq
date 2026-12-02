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
  nameServers: string[];
};

export const REGISTRY: RegistryExpectation[] = [
  {
    domain: "hussain.art",
    rdap: "https://rdap.centralnic.com/art/domain/hussain.art",
    registrarId: "303",
    registrar: "get.art (PDR)",
    nameServers: ["dns1.p04.nsone.net", "dns2.p04.nsone.net", "dns3.p04.nsone.net", "dns4.p04.nsone.net"],
  },
  {
    domain: "hussain-marzooq.com",
    rdap: "https://rdap.verisign.com/com/v1/domain/hussain-marzooq.com",
    registrarId: "625",
    registrar: "Name.com",
    nameServers: ["dns1.p05.nsone.net", "dns2.p05.nsone.net", "dns3.p05.nsone.net", "dns4.p05.nsone.net"],
  },
];

/** The registrar's lock: without it, a domain can be moved to another registrar. */
export const TRANSFER_LOCK = "client transfer prohibited";
export const RENEW_WITHIN_DAYS = 30;

export type DnsType = "NS" | "MX" | "TXT" | "CNAME";
export const DNS_TYPE_CODES: Record<DnsType, number> = { NS: 2, CNAME: 5, MX: 15, TXT: 16 };

export type DnsExpectation = { name: string; type: DnsType; values: string[]; what: string };

const ICLOUD = "iCloud mail";
const RESEND = "Resend";

/** Every record a change of would move the site or its mail; exact sets, in the form `normalizeDnsValue` gives. */
export const DNS_RECORDS: DnsExpectation[] = [
  { name: "hussain.art", type: "NS", values: REGISTRY[0]!.nameServers, what: "the name servers of hussain.art" },
  { name: "hussain-marzooq.com", type: "NS", values: REGISTRY[1]!.nameServers, what: "the name servers of hussain-marzooq.com" },
  { name: "hussain.art", type: "MX", values: ["10 mx01.mail.icloud.com", "10 mx02.mail.icloud.com"], what: `the mail servers of hussain.art (${ICLOUD})` },
  {
    name: "hussain.art",
    type: "TXT",
    values: [
      "v=spf1 include:icloud.com ~all",
      "apple-domain=2pEN20UoFducDykc",
      "google-site-verification=mkSg4LFbT2VXCR1FSmBUIKSiJ4_5_8-qGssAgcRz82Q",
    ],
    what: "the SPF, Apple and Google records of hussain.art",
  },
  { name: "sig1._domainkey.hussain.art", type: "CNAME", values: ["sig1.dkim.hussain.art.at.icloudmailadmin.com"], what: `the ${ICLOUD} signing record` },
  {
    name: "resend._domainkey.hussain.art",
    type: "TXT",
    values: [
      "p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDU9GAie1tGMoEqAU7lX7rHBeTw1sa3J3SEh5nIh6ey/NtdNLnS9wRkhVy5kQ74uErjXdMR+Z5Bg8xdtoeFRwD/DyxL7UxyDN2853PMtVyVpUVQ4dnCLXetFdPU6uREpqfdzQUf9h0zb2uN6ZWNf5yruJL52/h0dWFzf7ZZJ7DzpwIDAQAB",
    ],
    what: `the ${RESEND} signing key of hussain.art`,
  },
  { name: "send.hussain.art", type: "CNAME", values: ["send.forge.rmta.net"], what: `the ${RESEND} return-path record (send)` },
  { name: "rsend.hussain.art", type: "CNAME", values: ["rsend.forge.rmta.net"], what: `the ${RESEND} return-path record (rsend)` },
  { name: "_dmarc.hussain.art", type: "TXT", values: ["v=DMARC1; p=quarantine;"], what: "the DMARC policy of hussain.art" },
  {
    name: "resend._domainkey.news.hussain.art",
    type: "TXT",
    values: [
      "p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQCbSlnRpMx9Td5v/aJORWys1u7HgXLQ2Zsl0HsmDXuewf1QI8Z6vdRUJ86nHsKJW3H8xw/tLXXCmW7UOBv4HU4jEmUf1gxpYOmWO4mh2EJDxvFbrZ5NooHLiv2//kxJJYMnqFCQyQbiCxtnKJbkjccZmopS/kisAAw/WTTvaSufAwIDAQAB",
    ],
    what: `the ${RESEND} signing key of news.hussain.art`,
  },
  { name: "send.news.hussain.art", type: "MX", values: ["10 feedback-smtp.us-east-1.amazonses.com"], what: "the bounce record of news.hussain.art (MX)" },
  { name: "send.news.hussain.art", type: "TXT", values: ["v=spf1 include:amazonses.com ~all"], what: "the SPF record of news.hussain.art" },
  { name: "rsend.news.hussain.art", type: "CNAME", values: ["send.forge.rmta.net"], what: "the return-path record of news.hussain.art" },
  { name: "_dmarc.news.hussain.art", type: "TXT", values: ["v=DMARC1; p=quarantine;"], what: "the DMARC policy of news.hussain.art" },
  {
    name: "hussain-marzooq.com",
    type: "TXT",
    values: ["google-site-verification=ieobnIn5cjkxYKmYJL_ZqRVja9GWTeEZgZFOGVzKKBU"],
    what: "the Google record of hussain-marzooq.com",
  },
];

/**
 * The addresses visitors use, asked with HEAD (no body). hussain.art is checked on a file the CDN serves itself, so the
 * check never wakes the site's server; the other three are Netlify's own redirects.
 */
export const SITE_CHECKS: { url: string; status: number; location?: string; what: string }[] = [
  { url: "https://hussain.art/brand/icon-192.png", status: 200, what: "hussain.art" },
  { url: "https://www.hussain.art/", status: 301, location: "https://hussain.art/", what: "www.hussain.art" },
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
