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
    const { domain } = expected;
    if (!sameRecords(expected.nameServers, facts.nameServers)) {
      findings.push({
        key: `registry:${domain}:ns`,
        title: `Name servers changed — ${domain}`,
        text: `The name servers of ${domain} at the registry have changed.`,
        detail: `Now: ${facts.nameServers.join(", ") || "none"}. Whoever runs them controls the site and its email.`,
        solved: `The name servers of ${domain} at the registry are correct again.`,
      });
    }
    if (facts.registrarId !== expected.registrarId) {
      findings.push({
        key: `registry:${domain}:registrar`,
        title: `Registrar changed — ${domain}`,
        text: `The registrar of ${domain} is no longer ${expected.registrar}.`,
        detail: `The registry names registrar ${facts.registrarId ?? "none"} (IANA number).`,
        solved: `The registrar of ${domain} is ${expected.registrar} again.`,
      });
    }
    if (!facts.statuses.includes(TRANSFER_LOCK)) {
      findings.push({
        key: `registry:${domain}:lock`,
        title: `Transfer lock off — ${domain}`,
        text: `The transfer lock of ${domain} is off: it can be moved to another registrar.`,
        solved: `The transfer lock of ${domain} is on again.`,
      });
    }
    const expires = facts.expires ? Date.parse(facts.expires) : NaN;
    if (!Number.isFinite(expires) || expires - now.getTime() < RENEW_WITHIN_DAYS * DAY_MS) {
      findings.push({
        key: `registry:${domain}:expiry`,
        title: `Renew ${domain}`,
        text: Number.isFinite(expires) ? `The registration of ${domain} ends on ${utcDate(expires)}.` : `The registration of ${domain} has no end date the registry shows.`,
        detail: `Renew it at ${expected.registrar}.`,
        solved: `The registration of ${domain} is renewed.`,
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
  return {
    key: `dns:${record.name}:${record.type}`,
    title: `DNS changed — ${record.name}`,
    text: `${capitalize(record.what)} changed.`,
    detail: `Now: ${found.length ? found.map((value) => cut(value, 80)).join(" · ") : "nothing"}.`,
    solved: `${capitalize(record.what)}: correct again.`,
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
    if (response.status !== check.status) problem = `It answered ${response.status}${location ? ` (to ${location})` : ""}.`;
    else if (check.location && location !== check.location) problem = `It sends visitors to ${location ?? "nowhere"}.`;
  } catch (error) {
    problem = `No answer: ${message(error)}.`;
  }
  if (!problem) return null;
  return {
    key: `web:${check.what}`,
    title: check.location ? `Redirect broken — ${check.what}` : `${check.what} doesn't answer`,
    text: check.location ? `The address ${check.what} doesn't forward to hussain.art.` : `The site at ${check.what} doesn't answer as it should.`,
    detail: problem,
    solved: check.location ? `The address ${check.what} forwards to hussain.art again.` : `The site at ${check.what} answers again.`,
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

async function checkCertificate(now: Date): Promise<Finding[]> {
  let certificate: { validTo: number; names: string[] };
  try {
    certificate = await peerCertificate();
  } catch (error) {
    return [
      {
        key: "web:certificate",
        title: "Certificate problem",
        text: "The site's certificate can't be read or isn't trusted.",
        detail: `${message(error)}.`,
        solved: "The site's certificate works again.",
      },
    ];
  }
  const findings: Finding[] = [];
  if (!Number.isFinite(certificate.validTo) || certificate.validTo - now.getTime() < CERTIFICATE.renewWithinDays * DAY_MS) {
    findings.push({
      key: "web:certificate:expiry",
      title: "Certificate not renewed",
      text: Number.isFinite(certificate.validTo)
        ? `The site's certificate expires on ${utcDate(certificate.validTo)}.`
        : "The site's certificate has no end date.",
      detail: "Netlify renews it by itself about 30 days before; Domain management → HTTPS → Renew certificate does it at once.",
      solved: "The site's certificate is renewed.",
    });
  }
  const missing = CERTIFICATE.names.filter((name) => !certificate.names.includes(name));
  if (missing.length) {
    findings.push({
      key: "web:certificate:names",
      title: "Certificate misses a name",
      text: `The site's certificate doesn't cover ${missing.join(", ")}.`,
      detail: "Domain management → HTTPS → Renew certificate.",
      solved: "The site's certificate covers every name again.",
    });
  }
  return findings;
}

export async function checkWeb(now: Date): Promise<SourceResult> {
  const [addresses, certificate] = await Promise.all([Promise.all(SITE_CHECKS.map(checkAddress)), checkCertificate(now)]);
  return { ok: true, findings: [...addresses.filter((finding): finding is Finding => finding !== null), ...certificate] };
}
