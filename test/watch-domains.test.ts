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
    expect(result.ok && result.findings.map((finding) => [finding.key, finding.title, finding.text])).toEqual([
      [
        "registry:hussain.art:ns",
        "hussain.art's name servers changed",
        "They decide where your site and your email go. Not you? Someone may have your get.art account: sign in there now, change its password and put them back.",
      ],
      [
        "registry:hussain.art:registrar",
        "hussain.art moved to another company",
        "It is no longer registered at get.art. Not you? Your domain may have been stolen: write to get.art's support now.",
      ],
      [
        "registry:hussain.art:lock",
        "hussain.art isn't locked",
        "Its transfer lock is off, so it could be moved to another company. Turn the lock on in your get.art account.",
      ],
      [
        "registry:hussain-marzooq.com:expiry",
        "Renew hussain-marzooq.com before 20 December 2026",
        "The domain ends that day, and old links to your site stop with it. Renew it at Name.com.",
      ],
    ]);
    expect(result.ok && result.findings[0]!.detail).toBe(`They are now ns1.attacker.example. They should be ${REGISTRY[0]!.nameServers.join(", ")}.`);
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
          title: "hussain.art's mail servers changed",
          text: "Mail to your @hussain.art addresses may not reach you. Not you? Put it back in Netlify → DNS → hussain.art.",
          detail: "The record hussain.art (MX) now says: 10 mx.attacker.example. It should say: 10 mx01.mail.icloud.com · 10 mx02.mail.icloud.com.",
          solved: { title: "hussain.art's mail servers are right again", text: "They say what they should: nothing to do." },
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
    expect(result.ok && result.findings.map((finding) => finding.detail)).toEqual([
      "The record send.hussain.art (CNAME) now says: nothing. It should say: send.forge.rmta.net.",
    ]);
    override.dns = { cloudflare: { "hussain.art TXT": "fail" }, google: { "hussain.art TXT": "fail" } };
    await expect(checkDns()).rejects.toThrow("fetch failed");
  });
});

describe("every record in his words", () => {
  test("each of the 15 says what it is, what goes wrong, and where to put it back", async () => {
    for (const record of DNS_RECORDS) {
      const wrong = { [`${record.name} ${record.type}`]: ["wrong.example"] };
      override.dns = { cloudflare: wrong, google: wrong };
      const result = await checkDns();
      const [finding] = result.ok ? result.findings : [];
      expect(finding!.title).toMatch(/^(The|A|Google's|hussain\.art's|hussain-marzooq\.com's) .+ changed$/);
      expect(finding!.text).toMatch(/\. Not you\? Put it back in Netlify → DNS → hussain(\.art|-marzooq\.com)\.$/);
      // The record's own name and values are for the email.
      expect(`${finding!.title} ${finding!.text}`).not.toMatch(/_domainkey|_dmarc|SPF|DKIM|DMARC|CNAME|\bMX\b|\bTXT\b/);
      expect(finding!.detail).toContain(`The record ${record.name} (${record.type}) now says`);
      expect(typeof finding!.solved === "object" && finding!.solved!.title).toMatch(/ (is|are) right again$/);
    }
  });
});

describe("what is said once a problem ends", () => {
  const solved = async (check: Promise<SourceResult>) => {
    const result = await check;
    return result.ok ? result.findings.map((finding) => finding.solved?.title) : [];
  };

  test("the domains, the site's addresses and its certificate each say what is true again", async () => {
    override.registry = {
      "hussain.art": rdap(REGISTRY[0]!, { ns: ["ns1.attacker.example"], registrar: "1068", status: [], expires: "2026-12-20T17:23:54Z" }),
    };
    expect(await solved(checkRegistry(NOW))).toEqual([
      "hussain.art's name servers are right again",
      "hussain.art is at get.art again",
      "hussain.art is locked again",
      "hussain.art is renewed",
    ]);
    override.http = { "hussain.art": "fail", "www.hussain.art": { status: 200 } };
    certificate.validTo = "Dec 10 00:00:00 2026 GMT";
    certificate.names = "DNS:hussain.art";
    expect(await solved(checkWeb(NOW))).toEqual([
      "hussain.art is back",
      "www.hussain.art works again",
      "hussain.art's certificate is renewed",
      "The certificate covers every address again",
    ]);
  });
});

describe("checkWeb", () => {
  test("the site, its redirects and the certificate as they are: nothing found", async () => {
    expect(await checkWeb(NOW)).toEqual({ ok: true, findings: [] });
  });

  test("a broken redirect, a site that doesn't answer, and a certificate near its end are findings", async () => {
    override.http = { "hussain-marzooq.com": { status: 200 }, "www.hussain.art": { status: 301, location: "https://elsewhere.example/" }, "play.hussain.art": "fail", "hussain.art": "fail" };
    certificate.validTo = "Dec 10 00:00:00 2026 GMT";
    certificate.names = "DNS:hussain.art, DNS:*.hussain.art";
    const result = await checkWeb(NOW);
    const lands = "Visitors who use this address should land on hussain.art, and they don't. Look in Netlify → Domain management.";
    expect(result.ok && result.findings.map((finding) => [finding.key, finding.title, finding.text, finding.detail])).toEqual([
      ["web:hussain.art", "hussain.art is down", "Visitors can't open your site. Look in Netlify for the reason.", "The check got no answer: fetch failed."],
      ["web:www.hussain.art", "www.hussain.art is broken", lands, "It sends visitors to https://elsewhere.example/."],
      [
        "web:play.hussain.art",
        "play.hussain.art is broken",
        "Your interactive artworks play from this address. Until it works, visitors see their cover instead. Look in Netlify → Domain management.",
        "The check got no answer: fetch failed.",
      ],
      ["web:hussain-marzooq.com", "hussain-marzooq.com is broken", lands, "The check got answer 200, where 301 is right."],
      [
        "web:certificate:expiry",
        "hussain.art's certificate ends soon",
        "After 10 December 2026 visitors see a security warning instead of your site, and Netlify hasn't renewed it by itself. In Netlify, open Domain management → HTTPS and press Renew certificate.",
        undefined,
      ],
      [
        "web:certificate:names",
        "The certificate misses 2 addresses",
        "It doesn't cover hussain-marzooq.com, *.hussain-marzooq.com, so visitors there see a security warning. In Netlify, open Domain management → HTTPS and press Renew certificate.",
        undefined,
      ],
    ]);
  });

  test("a certificate that isn't trusted is a finding", async () => {
    certificate.error = "certificate has expired";
    const result = await checkWeb(NOW);
    expect(result.ok && result.findings).toEqual([
      {
        key: "web:certificate",
        title: "hussain.art's certificate has a problem",
        text: "Visitors may see a security warning instead of your site. In Netlify, open Domain management → HTTPS and press Renew certificate.",
        detail: "The check said: certificate has expired.",
        solved: { title: "hussain.art's certificate is fine again", text: "Visitors see no security warning." },
      },
    ]);
    expect(CERTIFICATE.host).toBe("hussain.art");
  });
});
