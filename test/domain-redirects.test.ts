import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PLAY_HOST } from "@/lib/nft/play-address";
import { normalizeSiteUrl } from "@/lib/seo/site-url";

const blocks = readFileSync("netlify.toml", "utf8").split("[[redirects]]").slice(1);
const field = (block: string, key: string) => block.match(new RegExp(`^\\s*${key} = (.+)$`, "m"))?.[1];

describe("old-domain redirects in netlify.toml", () => {
  const oldHosts = ["https://hussain-marzooq.com/*", "https://www.hussain-marzooq.com/*"];

  it("come before every other redirect rule", () => {
    expect(blocks.slice(0, oldHosts.length).map((b) => field(b, "from"))).toEqual(oldHosts.map((h) => `"${h}"`));
  });

  it("send every path to the site address with a forced 301", () => {
    for (const block of blocks.slice(0, oldHosts.length)) {
      expect(field(block, "to")).toBe(`"${normalizeSiteUrl(undefined)}/:splat"`);
      expect(field(block, "status")).toBe("301");
      expect(field(block, "force")).toBe("true");
    }
  });
});

// play.hussain.art serves an interactive artwork's page and nothing else: the page is code, and must never run on the
// address people sign in to. The first rule that matches is the one Netlify follows.
describe("play.hussain.art in netlify.toml", () => {
  const rules = blocks.map((block) => ({ from: field(block, "from"), to: field(block, "to"), status: field(block, "status"), force: field(block, "force") }));
  const at = (from: string) => rules.findIndex((rule) => rule.from === `"${from}"`);

  it("gives the artwork's page there, and sends everything else home", () => {
    expect(rules[at(`${PLAY_HOST}/play/*`)]).toMatchObject({ to: '"/play/:splat"', status: "200", force: "true" });
    expect(rules[at(`${PLAY_HOST}/*`)]).toMatchObject({ to: `"${normalizeSiteUrl(undefined)}/:splat"`, status: "301", force: "true" });
    expect(at(`${PLAY_HOST}/play/*`)).toBeLessThan(at(`${PLAY_HOST}/*`));
  });

  it("never gives it on hussain.art", () => {
    const rule = rules[at(`${normalizeSiteUrl(undefined)}/play/*`)];
    expect(rule).toMatchObject({ to: `"${PLAY_HOST}/play/:splat"`, status: "301", force: "true" });
  });
});
