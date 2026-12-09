import { describe, expect, test } from "vitest";
import {
  captureVisit,
  hostOf,
  inquirySourceOf,
  OWN_HOSTS,
  sourceDetails,
  sourceLine,
  sourceText,
} from "@/lib/visit-source";

// Where an inquiry came from (LEAD1): recorded on the visit's first page, checked again by the server, shown in admin.

const KEY = "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcde";

describe("captureVisit", () => {
  test("keeps the referring site's host only, never its page or query", () => {
    const visit = captureVisit({
      referrer: "https://www.perplexity.ai/search/portrait-photographer-dubai?q=secret",
      href: "https://hussain.art/services/portraits",
      ownHosts: OWN_HOSTS,
    });
    expect(visit.referrerHost).toBe("www.perplexity.ai");
    expect(JSON.stringify(visit)).not.toMatch(/secret|search/);
  });

  test("reads the link's campaign tags and keeps the path without its query", () => {
    expect(
      captureVisit({
        referrer: "",
        href: "https://hussain.art/contact?utm_source=chatgpt.com&utm_medium=referral&utm_campaign=spring&service=x",
        ownHosts: OWN_HOSTS,
      })
    ).toEqual({
      referrerHost: null,
      landingPath: "/contact",
      utmSource: "chatgpt.com",
      utmMedium: "referral",
      utmCampaign: "spring",
    });
  });

  test("arriving from the site itself, or the old domain, is no source", () => {
    for (const referrer of ["https://hussain.art/about", "https://www.hussain-marzooq.com/", "http://localhost:3100/x"]) {
      expect(captureVisit({ referrer, href: "http://localhost:3100/", ownHosts: [...OWN_HOSTS, "localhost"] }).referrerHost).toBeNull();
    }
  });

  test("a public gallery's key never leaves the browser", () => {
    const visit = captureVisit({ referrer: "", href: `https://hussain.art/g/client-shoot/${KEY}`, ownHosts: OWN_HOSTS });
    expect(visit.landingPath).toBe("/g/client-shoot");
  });
});

describe("hostOf", () => {
  test.each([
    ["https://chatgpt.com/c/123", "chatgpt.com"],
    ["https://GEMINI.google.com/app", "gemini.google.com"],
    ["android-app://com.google.android.gm/", null],
    ["javascript:alert(1)", null],
    ["https://localhost/", null],
    ["not a url", null],
  ])("%s → %s", (address, host) => {
    expect(hostOf(address)).toBe(host);
  });
});

describe("inquirySourceOf — what the server keeps", () => {
  test("keeps checked values", () => {
    expect(
      inquirySourceOf({
        referrerHost: "chatgpt.com",
        landingPath: "/services/weddings",
        utmSource: "chatgpt.com",
        utmMedium: null,
        utmCampaign: "",
        foundVia: "ai",
      })
    ).toEqual({
      referrerHost: "chatgpt.com",
      landingPath: "/services/weddings",
      utmSource: "chatgpt.com",
      utmMedium: null,
      utmCampaign: null,
      foundVia: "ai",
    });
  });

  test("drops what does not fit instead of refusing", () => {
    expect(
      inquirySourceOf({
        referrerHost: "evil.example/<script>",
        landingPath: "//evil.example/x",
        utmSource: { $gt: "" },
        utmMedium: 42,
        utmCampaign: "x".repeat(500),
        foundVia: "tiktok",
      })
    ).toEqual({
      referrerHost: null,
      landingPath: null,
      utmSource: null,
      utmMedium: null,
      utmCampaign: "x".repeat(120),
      foundVia: null,
    });
  });

  test("cuts a gallery key the browser forgot to cut, and a query", () => {
    expect(inquirySourceOf({ landingPath: `/g/shoot/${KEY}?a=1` })?.landingPath).toBe("/g/shoot");
  });

  test("nothing usable → null; not an object → null", () => {
    expect(inquirySourceOf({ referrerHost: "", foundVia: "nope" })).toBeNull();
    expect(inquirySourceOf(null)).toBeNull();
    expect(inquirySourceOf(["chatgpt.com"])).toBeNull();
    expect(inquirySourceOf("chatgpt.com")).toBeNull();
  });

  test("text is one plain line", () => {
    expect(sourceText("  spring\n\u2028sale\u0000 ")).toBe("spring sale");
  });
});

describe("sourceLine and sourceDetails", () => {
  const base = { referrerHost: null, landingPath: null, utmSource: null, utmMedium: null, utmCampaign: null, foundVia: null };

  test("the approved line", () => {
    expect(sourceLine({ ...base, referrerHost: "chatgpt.com", foundVia: "ai" })).toBe(
      "From chatgpt.com · Said: ChatGPT or another AI assistant"
    );
    expect(sourceLine({ ...base, referrerHost: "instagram.com", utmCampaign: "spring" })).toBe("From instagram.com · campaign spring");
    expect(sourceLine({ ...base, utmSource: "chatgpt.com" })).toBe("From chatgpt.com");
    expect(sourceLine({ ...base, referrerHost: "l.instagram.com", utmSource: "ig" })).toBe("From l.instagram.com (ig)");
    expect(sourceLine({ ...base, foundVia: "referral" })).toBe("Said: A friend or a client");
    expect(sourceLine({ ...base, utmCampaign: "spring" })).toBe("Campaign spring");
    expect(sourceLine(null)).toBe("");
  });

  test("the opened inquiry's rows, only those with a value", () => {
    expect(sourceDetails({ ...base, referrerHost: "chatgpt.com", landingPath: "/contact", utmCampaign: "spring", utmMedium: "referral" })).toEqual([
      { label: "Came from", value: "chatgpt.com" },
      { label: "First page", value: "/contact" },
      { label: "Campaign", value: "spring · referral" },
    ]);
    expect(sourceDetails(null)).toEqual([]);
  });
});
