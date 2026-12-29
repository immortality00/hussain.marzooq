import { afterEach, describe, expect, test, vi } from "vitest";
import { findingLinks, findingSeverity } from "@/lib/alerts";
import { checkKeys, keyEnd } from "@/lib/server/watch/keys";

// The day the site's Pinata key ends, read from the key itself (a signed token whose middle part holds it): said 30 days
// before, and once it is over.

const token = (payload: unknown) => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.signature`;
const END = Date.parse("2027-11-12T09:30:00Z") / 1000;

const findings = async (key: string, now: string) => {
  vi.stubEnv("PINATA_JWT", key);
  const result = await checkKeys(new Date(now));
  return result.ok ? result.findings : result.error;
};

afterEach(() => vi.unstubAllEnvs());

describe("checkKeys", () => {
  test("nothing to say until 30 days before the end", async () => {
    expect(await findings(token({ exp: END }), "2026-12-28T12:00:00Z")).toEqual([]);
    expect(await findings(token({ exp: END }), "2027-10-13T09:29:59Z")).toEqual([]);
  });

  test("from then on it names the day, what stops, what doesn't, and what to do", async () => {
    expect(await findings(`${token({ exp: END })}\n`, "2027-10-13T09:30:00Z")).toEqual([
      {
        key: "key:pinata",
        title: "Your Pinata key ends on 12 November 2027",
        text: "After that day you can't mint on your site. Artworks already minted stay as they are. Make a new key at Pinata (Files: Write), put it in Netlify as PINATA_JWT, then deploy your site again.",
        solved: { title: "Your site has a new Pinata key", text: "You can mint as usual." },
      },
    ]);
  });

  test("once it is over, it says that minting has stopped; a new key ends it", async () => {
    expect(await findings(token({ exp: END }), "2027-11-12T09:30:00Z")).toMatchObject([
      {
        key: "key:pinata",
        title: "Your Pinata key has ended",
        text: "You can't mint on your site until it has a new one. Artworks already minted stay as they are. Make a new key at Pinata (Files: Write), put it in Netlify as PINATA_JWT, then deploy your site again.",
      },
    ]);
    expect(await findings(token({ exp: END + 365 * 86_400 }), "2027-11-12T09:30:00Z")).toEqual([]);
  });

  test("no key, one with no end, or one that can't be read is no finding", async () => {
    for (const key of ["", "   ", "not-a-key", "a.b.c", "a.bnVsbA.c", token({}), token({ exp: "soon" }), token({ exp: null })]) {
      expect(await findings(key, "2030-01-01T00:00:00Z")).toEqual([]);
    }
    expect(keyEnd(token({ exp: END }))).toBe(END * 1000);
  });

  test("its alert needs a look, and opens where a new key is made and where it goes", () => {
    expect(findingSeverity("key:pinata")).toBe("warning");
    expect(findingLinks("key:pinata")).toEqual([
      { label: "Open Pinata's API keys", href: "https://app.pinata.cloud/developers/api-keys" },
      { label: "Open the site's variables in Netlify", href: "https://app.netlify.com/projects/hussain-marzooq/configuration/env" },
    ]);
  });
});
