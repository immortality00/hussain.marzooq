import { describe, expect, test } from "vitest";
import { contentSecurityPolicy } from "@/lib/content-security";
import { isFolderCid, PLAY_HOST, playHeaders, playSource, playUrl } from "@/lib/nft/play-address";

const CID = "bafybeibyaywgkimlcfago4nmeov3hirnnl3vabdlrkjnhj332z4dg766su";
const LIVE = "https://hussain.art";
const policyOf = (site: string) => new Map(playHeaders(site)["Content-Security-Policy"]!.split("; ").map((part) => [part.split(" ")[0]!, part.split(" ").slice(1).join(" ")]));

describe("where an interactive artwork's page runs", () => {
  test("on its own address on the live site, on the site's own on a test site", () => {
    expect(playUrl(CID, LIVE)).toBe(`${PLAY_HOST}/play/${CID}`);
    for (const site of ["http://localhost:3200", "https://hussain.art.example.org", "https://www.hussain.art"]) expect(playUrl(CID, site)).toBe(`/play/${CID}`);
    expect([playSource(LIVE), playSource("http://localhost:3200")]).toEqual([PLAY_HOST, "'self'"]);
  });

  test("the site may frame it, and ask whether it is there", () => {
    const policy = contentSecurityPolicy({ isDev: false }).split("; ");
    for (const name of ["frame-src", "connect-src"]) expect(policy.find((part) => part.startsWith(`${name} `))?.split(" ")).toContain(playSource());
  });

  test("it is sealed: no origin, no request, no form, no window, only its own script and hussain.art's pictures", () => {
    const policy = policyOf(LIVE);
    expect(policy.get("sandbox")).toBe("allow-scripts");
    expect(policy.get("default-src")).toBe("'none'");
    expect(policy.get("script-src")).toBe("'unsafe-inline'");
    expect(policy.get("img-src")).toBe("https://hussain.art data: blob:");
    for (const name of ["connect-src", "frame-src", "worker-src", "object-src"]) expect(policy.has(name), name).toBe(false);
    expect([policy.get("form-action"), policy.get("base-uri")]).toEqual(["'none'", "'none'"]);
  });

  test("only hussain.art may show it or ask for it; on a test site only the test site", () => {
    expect(policyOf(LIVE).get("frame-ancestors")).toBe(LIVE);
    expect(playHeaders(LIVE)["Access-Control-Allow-Origin"]).toBe(LIVE);
    expect(policyOf("http://localhost:3200").get("frame-ancestors")).toBe("'self'");
    expect(playHeaders("http://localhost:3200")).not.toHaveProperty("Access-Control-Allow-Origin");
  });

  test("only a folder's address is ever looked up", () => {
    expect(isFolderCid(CID)).toBe(true);
    for (const other of ["", "bafybei", `${CID}x`, CID.toUpperCase(), "bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku", "../admin", { $ne: "" }, null]) expect(isFolderCid(other), String(other)).toBe(false);
  });
});
