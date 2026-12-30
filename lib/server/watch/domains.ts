import { connect } from "node:tls";
import {
  CERTIFICATE,
  DNS_RECORDS,
  DNS_TYPE_CODES,
  normalizeDnsValue,
  rdapFacts,
  REGISTRY,
  RENEW_WITHIN_DAYS,
  sameRecords,
  SITE_CHECKS,
  TRANSFER_LOCK,
  type DnsExpectation,
} from "@/lib/domain-expected";
import { capitalize, cut, utcDate } from "@/lib/watch-message";
import type { Finding, SourceResult } from "@/lib/watch-findings";

// The domains, every 10 minutes: their registry records (RDAP), their DNS (Cloudflare's resolver, a mismatch confirmed
// at Google's — a cache can be a few minutes behind), and the addresses and certificate visitors meet. All free, keyless.

const TIMEOUT_MS = 6_000;
const DAY_MS = 24 * 60 * 60_000;

async function fetchJson(url: string, accept: string): Promise<unknown> {
  const response = await fetch(url, { headers: { accept }, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`${new URL(url).host} answered ${response.status}`);
  return response.json();
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export async function checkRegistry(now: Date): Promise<SourceResult> {
  const records = await Promise.all(REGISTRY.map((domain) => fetchJson(domain.rdap, "application/rdap+json, application/json")));
  const findings: Finding[] = [];
  REGISTRY.forEach((expected, index) => {
    const facts = rdapFacts(records[index]);
    const { domain, registrar, carries } = expected;
    if (!sameRecords(expected.nameServers, facts.nameServers)) {
      findings.push({
        key: `registry:${domain}:ns`,
        title: `${domain}'s name servers changed`,
        text: `They decide where ${carries} go. Not you? Someone may have your ${registrar} account: sign in there now, change its password and put them back.`,
        detail: `They are now ${facts.nameServers.join(", ") || "none"}. They should be ${expected.nameServers.join(", ")}.`,
        solved: { title: `${domain}'s name servers are right again`, text: `${capitalize(carries)} go where they should.` },
      });
    }
    if (facts.registrarId !== expected.registrarId) {
      findings.push({
        key: `registry:${domain}:registrar`,
        title: `${domain} moved to another company`,
        text: `It is no longer registered at ${registrar}. Not you? Your domain may have been stolen: write to ${registrar}'s support now.`,
        detail: facts.registrarId ? `The registry now names company number ${facts.registrarId} (its IANA number).` : "The registry names no company for it.",
        solved: { title: `${domain} is at ${registrar} again`, text: "The registry names the right company." },
      });
    }
    if (!facts.statuses.includes(TRANSFER_LOCK)) {
      findings.push({
        key: `registry:${domain}:lock`,
        title: `${domain} isn't locked`,
        text: `Its transfer lock is off, so it could be moved to another company. Turn the lock on in your ${registrar} account.`,
        solved: { title: `${domain} is locked again`, text: "It can't be moved to another company." },
      });
    }
    const expires = facts.expires ? Date.parse(facts.expires) : NaN;
    if (!Number.isFinite(expires) || expires - now.getTime() < RENEW_WITHIN_DAYS * DAY_MS) {
      findings.push({
        key: `registry:${domain}:expiry`,
        title: Number.isFinite(expires) ? `Renew ${domain} before ${utcDate(expires)}` : `Check when ${domain} ends`,
        text: Number.isFinite(expires)
          ? `The domain ends that day, and ${carries} stop with it. Renew it at ${registrar}.`
          : `The registry shows no end date for it. Look it up in your ${registrar} account.`,
        solved: { title: `${domain} is renewed`, text: `It ends more than ${RENEW_WITHIN_DAYS} days from now.` },
      });
    }
  });
  return { ok: true, findings };
}

type Resolver = "cloudflare" | "google";
const RESOLVERS: Record<Resolver, string> = {
  cloudflare: "https://cloudflare-dns.com/dns-query",
  google: "https://dns.google/resolve",
};

async function lookup(resolver: Resolver, record: DnsExpectation): Promise<string[]> {
  const query = new URLSearchParams({ name: record.name, type: record.type });
  const body = (await fetchJson(`${RESOLVERS[resolver]}?${query}`, "application/dns-json")) as { Status?: unknown; Answer?: unknown };
  if (body.Status === 3) return [];
  if (body.Status !== 0) throw new Error(`${resolver === "google" ? "Google" : "Cloudflare"} DNS answered status ${String(body.Status)} for ${record.name}`);
  const answers = Array.isArray(body.Answer) ? (body.Answer as { type?: unknown; data?: unknown }[]) : [];
  return answers
    .filter((answer) => answer.type === DNS_TYPE_CODES[record.type] && typeof answer.data === "string")
    .map((answer) => normalizeDnsValue(record.type, answer.data as string));
}

async function checkRecord(record: DnsExpectation): Promise<Finding | null> {
  let found: string[];
  try {
    found = await lookup("cloudflare", record);
  } catch {
    found = await lookup("google", record);
  }
  if (sameRecords(record.values, found)) return null;
  try {
    const second = await lookup("google", record);
    if (sameRecords(record.values, second)) return null;
    found = second;
  } catch {
    // Google didn't answer: Cloudflare's answer stands (and a finding alerts only on its second run).
  }
  const says = (values: string[]) => (values.length ? values.map((value) => cut(value, 80)).join(" · ") : "nothing");
  const domain = REGISTRY.find((entry) => record.name === entry.domain || record.name.endsWith(`.${entry.domain}`))!.domain;
  const what = record.what.startsWith(domain) ? record.what : capitalize(record.what);
  return {
    key: `dns:${record.name}:${record.type}`,
    title: `${what} changed`,
    text: `${record.matters} Not you? Put it back in Netlify → DNS → ${domain}.`,
    detail: `The record ${record.name} (${record.type}) now says: ${says(found)}. It should say: ${says(record.values)}.`,
    solved: { title: `${what} ${record.plural ? "are" : "is"} right again`, text: `${record.plural ? "They say what they" : "It says what it"} should: nothing to do.` },
  };
}

export async function checkDns(): Promise<SourceResult> {
  const findings = await Promise.all(DNS_RECORDS.map(checkRecord));
  return { ok: true, findings: findings.filter((finding): finding is Finding => finding !== null) };
}

async function checkAddress(check: (typeof SITE_CHECKS)[number]): Promise<Finding | null> {
  let problem: string | null = null;
  try {
    const response = await fetch(check.url, { method: "HEAD", redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
    const location = response.headers.get("location");
    if (response.status !== check.status) problem = `The check got answer ${response.status}${location ? `, to ${location}` : ""}, where ${check.status} is right.`;
    else if (check.location && location !== check.location) problem = `It sends visitors to ${location ?? "nowhere"}.`;
  } catch (error) {
    problem = `The check got no answer: ${message(error)}.`;
  }
  if (!problem) return null;
  return {
    key: `web:${check.what}`,
    title: check.location ? `${check.what} is broken` : `${check.what} is down`,
    text: check.location
      ? `${check.words?.broken ?? "Visitors who use this address should land on hussain.art, and they don't."} Look in Netlify → Domain management.`
      : "Visitors can't open your site. Look in Netlify for the reason.",
    detail: problem,
    solved: check.location
      ? { title: `${check.what} works again`, text: check.words?.solved ?? "Visitors who use this address land on hussain.art." }
      : { title: `${check.what} is back`, text: "Visitors can open your site again." },
  };
}

function peerCertificate(): Promise<{ validTo: number; names: string[] }> {
  return new Promise((resolve, reject) => {
    const socket = connect({ host: CERTIFICATE.host, port: 443, servername: CERTIFICATE.host, timeout: TIMEOUT_MS }, () => {
      const certificate = socket.getPeerCertificate();
      socket.end();
      const names = (certificate.subjectaltname ?? "")
        .split(",")
        .map((entry) => entry.trim().replace(/^DNS:/, "").toLowerCase())
        .filter(Boolean);
      resolve({ validTo: Date.parse(certificate.valid_to), names });
    });
    socket.on("timeout", () => {
      socket.destroy();
      reject(new Error(`no answer in ${TIMEOUT_MS / 1000} s`));
    });
    socket.on("error", reject);
  });
}

const RENEW_CERTIFICATE = "In Netlify, open Domain management → HTTPS and press Renew certificate.";
const NO_WARNING = "Visitors see no security warning.";

async function checkCertificate(now: Date): Promise<Finding[]> {
  let certificate: { validTo: number; names: string[] };
  try {
    certificate = await peerCertificate();
  } catch (error) {
    return [
      {
        key: "web:certificate",
        title: "hussain.art's certificate has a problem",
        text: `Visitors may see a security warning instead of your site. ${RENEW_CERTIFICATE}`,
        detail: `The check said: ${message(error)}.`,
        solved: { title: "hussain.art's certificate is fine again", text: NO_WARNING },
      },
    ];
  }
  const findings: Finding[] = [];
  if (!Number.isFinite(certificate.validTo) || certificate.validTo - now.getTime() < CERTIFICATE.renewWithinDays * DAY_MS) {
    findings.push({
      key: "web:certificate:expiry",
      title: "hussain.art's certificate ends soon",
      text: `${
        Number.isFinite(certificate.validTo)
          ? `After ${utcDate(certificate.validTo)} visitors see a security warning instead of your site, and Netlify hasn't renewed it by itself.`
          : "It shows no end date, so visitors may see a security warning."
      } ${RENEW_CERTIFICATE}`,
      solved: { title: "hussain.art's certificate is renewed", text: NO_WARNING },
    });
  }
  const missing = CERTIFICATE.names.filter((name) => !certificate.names.includes(name));
  if (missing.length) {
    findings.push({
      key: "web:certificate:names",
      title: `The certificate misses ${missing.length === 1 ? "an address" : `${missing.length} addresses`}`,
      text: `It doesn't cover ${missing.join(", ")}, so visitors there see a security warning. ${RENEW_CERTIFICATE}`,
      solved: { title: "The certificate covers every address again", text: NO_WARNING },
    });
  }
  return findings;
}

export async function checkWeb(now: Date): Promise<SourceResult> {
  const [addresses, certificate] = await Promise.all([Promise.all(SITE_CHECKS.map(checkAddress)), checkCertificate(now)]);
  return { ok: true, findings: [...addresses.filter((finding): finding is Finding => finding !== null), ...certificate] };
}
