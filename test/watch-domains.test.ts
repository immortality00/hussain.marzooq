import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { CERTIFICATE, DNS_RECORDS, normalizeDnsValue, rdapFacts, REGISTRY, sameRecords, SITE_CHECKS } from "@/lib/domain-expected";

// The domain checks against stand-in registries, resolvers and the site, shaped like the real answers read on
// 2026-12-02 (RDAP from CentralNic and Verisign, DNS-over-HTTPS from Cloudflare and Google).

const { certificate } = vi.hoisted(() => ({
  certificate: { validTo: "Jan 20 00:20:46 2027 GMT", names: "DNS:*.hussain-marzooq.com, DNS:*.hussain.art, DNS:hussain-marzooq.com, DNS:hussain.art", error: null as string | null },
}));

vi.mock("node:tls", () => ({
  connect: (_options: unknown, ready: () => void) => {
    const handlers: Record<string, (error: Error) => void> = {};
    const socket = {
      getPeerCertificate: () => ({ valid_to: certificate.validTo, subjectaltname: certificate.names }),
      end: () => {},
      destroy: () => {},
      on: (name: string, handler: (error: Error) => void) => {
        handlers[name] = handler;
        return socket;
      },
    };
    queueMicrotask(() => (certificate.error ? handlers.error?.(new Error(certificate.error)) : ready()));
    return socket;
  },
}));

import { checkDns, checkRegistry, checkWeb } from "@/lib/server/watch/domains";
import type { SourceResult } from "@/lib/watch-findings";

const NOW = new Date("2026-12-02T10:00:00Z");

const rdap = (domain: (typeof REGISTRY)[number], changes: { ns?: string[]; registrar?: string; status?: string[]; expires?: string } = {}) => ({
  objectClassName: "domain",
  ldhName: domain.domain.toUpperCase(),
  status: changes.status ?? ["client transfer prohibited"],
  nameservers: (changes.ns ?? domain.nameServers).map((ns) => ({ objectClassName: "nameserver", ldhName: ns.toUpperCase() })),
  entities: [
    { objectClassName: "entity", roles: ["registrant"], handle: "C1" },
    { objectClassName: "entity", roles: ["registrar"], handle: "R", publicIds: [{ type: "IANA Registrar ID", identifier: changes.registrar ?? domain.registrarId }] },
  ],
  events: [
    { eventAction: "registration", eventDate: "2026-10-22T00:04:51.0Z" },
    { eventAction: "expiration", eventDate: changes.expires ?? "2027-10-22T23:59:59.0Z" },
  ],
});

const TYPE_CODES = { NS: 2, CNAME: 5, MX: 15, TXT: 16 } as const;

/** Cloudflare quotes TXT records and ends names with a dot; Google sends TXT plain. */
function dohAnswer(resolver: "cloudflare" | "google", name: string, type: keyof typeof TYPE_CODES, values: string[]) {
  return {
    Status: 0,
    Answer: values.map((value) => ({
      name: `${name}.`,
      type: TYPE_CODES[type],
      data: type === "TXT" ? (resolver === "cloudflare" ? `"${value}"` : value) : `${value}.`,
    })),
  };
}

type Override = { registry?: Record<string, unknown>; dns?: Partial<Record<"cloudflare" | "google", Record<string, string[] | "fail">>>; http?: Record<string, { status: number; location?: string } | "fail"> };
let override: Override = {};

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

beforeEach(() => {
  override = {};
  certificate.validTo = "Jan 20 00:20:46 2027 GMT";
  certificate.names = "DNS:*.hussain-marzooq.com, DNS:*.hussain.art, DNS:hussain-marzooq.com, DNS:hussain.art";
  certificate.error = null;
  vi.stubGlobal("fetch", async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const registry = REGISTRY.find((domain) => domain.rdap === url.href);
    if (registry) {
      const body = override.registry?.[registry.domain];
      if (body === "fail") return new Response("busy", { status: 503 });
      return json(body ?? rdap(registry));
    }
    if (url.host === "cloudflare-dns.com" || url.host === "dns.google") {
      const resolver = url.host === "dns.google" ? "google" : "cloudflare";
      const name = url.searchParams.get("name")!;
      const type = url.searchParams.get("type") as keyof typeof TYPE_CODES;
      const changed = override.dns?.[resolver]?.[`${name} ${type}`];
      if (changed === "fail") throw new TypeError("fetch failed");
      const expected = DNS_RECORDS.find((record) => record.name === name && record.type === type)!;
      return json(dohAnswer(resolver, name, type, changed ?? expected.values));
    }
    const site = SITE_CHECKS.find((check) => check.url === url.href);
    if (site) {
      expect(init?.method).toBe("HEAD");
      expect(init?.redirect).toBe("manual");
      const answer = override.http?.[site.what] ?? { status: site.status, location: site.location };
      if (answer === "fail") throw new TypeError("fetch failed");
      return new Response(null, { status: answer.status, headers: answer.location ? { location: answer.location } : {} });
    }
    throw new Error(`unexpected fetch ${url.href}`);
  });
});

afterEach(() => vi.unstubAllGlobals());

describe("reading answers", () => {
  test("DNS values: names lowercase without the dot; TXT joined from Cloudflare's quoted parts or Google's plain text", () => {
    expect(normalizeDnsValue("NS", "DNS1.P04.NSONE.NET.")).toBe("dns1.p04.nsone.net");
    expect(normalizeDnsValue("MX", "10 mx01.mail.icloud.com.")).toBe("10 mx01.mail.icloud.com");
    expect(normalizeDnsValue("TXT", '"v=DMARC1; p=quarantine;"')).toBe("v=DMARC1; p=quarantine;");
    expect(normalizeDnsValue("TXT", '"p=MIGfMA0" "GCSqGSIb3"')).toBe("p=MIGfMA0GCSqGSIb3");
    expect(normalizeDnsValue("TXT", "v=spf1 include:icloud.com ~all")).toBe("v=spf1 include:icloud.com ~all");
    expect(normalizeDnsValue("TXT", '"say \\"hi\\""')).toBe('say "hi"');
  });

  test("record sets compare without order or repeats", () => {
    expect(sameRecords(["a", "b"], ["b", "a", "a"])).toBe(true);
    expect(sameRecords(["a", "b"], ["a"])).toBe(false);
    expect(sameRecords(["a"], ["a", "c"])).toBe(false);
  });

  test("RDAP: name servers, the registrar's IANA number, statuses, expiry", () => {
    expect(rdapFacts(rdap(REGISTRY[0]!))).toEqual({
      nameServers: REGISTRY[0]!.nameServers,
      registrarId: "303",
      statuses: ["client transfer prohibited"],
      expires: "2027-10-22T23:59:59.0Z",
    });
    expect(rdapFacts(null)).toEqual({ nameServers: [], registrarId: null, statuses: [], expires: null });
  });
});

describe("checkRegistry", () => {
  test("both domains as they are: nothing found", async () => {
    expect(await checkRegistry(NOW)).toEqual({ ok: true, findings: [] });
  });

  test("new name servers, another registrar, the lock off, and an expiry under 30 days are each a finding", async () => {
    override.registry = {
      "hussain.art": rdap(REGISTRY[0]!, { ns: ["ns1.attacker.example"], registrar: "1068", status: ["server transfer prohibited"] }),
      "hussain-marzooq.com": rdap(REGISTRY[1]!, { expires: "2026-12-20T17:23:54Z" }),
    };
    const result = await checkRegistry(NOW);
    expect(result.ok && result.findings.map((finding) => [finding.key, finding.text])).toEqual([
      ["registry:hussain.art:ns", "The name servers of hussain.art at the registry have changed."],
      ["registry:hussain.art:registrar", "The registrar of hussain.art is no longer get.art (PDR)."],
      ["registry:hussain.art:lock", "The transfer lock of hussain.art is off: it can be moved to another registrar."],
      ["registry:hussain-marzooq.com:expiry", "The registration of hussain-marzooq.com ends on 20 December 2026."],
    ]);
  });

  test("a registry that doesn't answer makes the check fail, not a finding", async () => {
    override.registry = { "hussain.art": "fail" };
    await expect(checkRegistry(NOW)).rejects.toThrow("rdap.centralnic.com answered 503");
  });
});

describe("checkDns", () => {
  test("every record as it is: nothing found", async () => {
    expect(await checkDns()).toEqual({ ok: true, findings: [] });
  });

  test("a changed record found by both resolvers is a finding with what is there now", async () => {
    override.dns = {
      cloudflare: { "hussain.art MX": ["10 mx.attacker.example"] },
      google: { "hussain.art MX": ["10 mx.attacker.example"] },
    };
    const result = await checkDns();
    expect(result).toEqual({
      ok: true,
      findings: [
        {
          key: "dns:hussain.art:MX",
          title: "DNS changed — hussain.art",
          text: "The mail servers of hussain.art (iCloud mail) changed.",
          detail: "Now: 10 mx.attacker.example.",
          solved: "The mail servers of hussain.art (iCloud mail): correct again.",
        },
      ],
    });
  });

  test("Cloudflare behind Google (a cache) is not a finding; Cloudflare down falls back to Google", async () => {
    override.dns = { cloudflare: { "_dmarc.hussain.art TXT": ["v=DMARC1; p=none;"], "hussain.art NS": "fail" } };
    expect(await checkDns()).toEqual({ ok: true, findings: [] });
  });

  test("a deleted record is a finding; both resolvers down makes the check fail", async () => {
    override.dns = { cloudflare: { "send.hussain.art CNAME": [] }, google: { "send.hussain.art CNAME": [] } };
    const result = await checkDns();
    expect(result.ok && result.findings.map((finding) => finding.detail)).toEqual(["Now: nothing."]);
    override.dns = { cloudflare: { "hussain.art TXT": "fail" }, google: { "hussain.art TXT": "fail" } };
    await expect(checkDns()).rejects.toThrow("fetch failed");
  });
});

describe("what is said once a problem ends", () => {
  const solved = async (check: Promise<SourceResult>) => {
    const result = await check;
    return result.ok ? result.findings.map((finding) => finding.solved) : [];
  };

  test("the domains, the site's addresses and its certificate each say what is true again", async () => {
    override.registry = {
      "hussain.art": rdap(REGISTRY[0]!, { ns: ["ns1.attacker.example"], registrar: "1068", status: [], expires: "2026-12-20T17:23:54Z" }),
    };
    expect(await solved(checkRegistry(NOW))).toEqual([
      "The name servers of hussain.art at the registry are correct again.",
      "The registrar of hussain.art is get.art (PDR) again.",
      "The transfer lock of hussain.art is on again.",
      "The registration of hussain.art is renewed.",
    ]);
    override.http = { "hussain.art": "fail", "www.hussain.art": { status: 200 } };
    certificate.validTo = "Dec 10 00:00:00 2026 GMT";
    certificate.names = "DNS:hussain.art";
    expect(await solved(checkWeb(NOW))).toEqual([
      "The site at hussain.art answers again.",
      "The address www.hussain.art forwards to hussain.art again.",
      "The site's certificate is renewed.",
      "The site's certificate covers every name again.",
    ]);
  });
});

describe("checkWeb", () => {
  test("the site, its redirects and the certificate as they are: nothing found", async () => {
    expect(await checkWeb(NOW)).toEqual({ ok: true, findings: [] });
  });

  test("a broken redirect, a site that doesn't answer, and a certificate near its end are findings", async () => {
    override.http = { "hussain-marzooq.com": { status: 200 }, "www.hussain.art": { status: 301, location: "https://elsewhere.example/" }, "hussain.art": "fail" };
    certificate.validTo = "Dec 10 00:00:00 2026 GMT";
    certificate.names = "DNS:hussain.art, DNS:*.hussain.art";
    const result = await checkWeb(NOW);
    expect(result.ok && result.findings.map((finding) => [finding.key, finding.text, finding.detail])).toEqual([
      ["web:hussain.art", "The site at hussain.art doesn't answer as it should.", "No answer: fetch failed."],
      ["web:www.hussain.art", "The address www.hussain.art doesn't forward to hussain.art.", "It sends visitors to https://elsewhere.example/."],
      ["web:hussain-marzooq.com", "The address hussain-marzooq.com doesn't forward to hussain.art.", "It answered 200."],
      ["web:certificate:expiry", "The site's certificate expires on 10 December 2026.", expect.stringContaining("Renew certificate")],
      ["web:certificate:names", "The site's certificate doesn't cover hussain-marzooq.com, *.hussain-marzooq.com.", expect.any(String)],
    ]);
  });

  test("a certificate that isn't trusted is a finding", async () => {
    certificate.error = "certificate has expired";
    const result = await checkWeb(NOW);
    expect(result.ok && result.findings).toEqual([
      {
        key: "web:certificate",
        title: "Certificate problem",
        text: "The site's certificate can't be read or isn't trusted.",
        detail: "certificate has expired.",
        solved: "The site's certificate works again.",
      },
    ]);
    expect(CERTIFICATE.host).toBe("hussain.art");
  });
});
