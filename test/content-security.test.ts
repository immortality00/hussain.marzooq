import { describe, expect, test } from "vitest";
import { buildCustomRoute } from "next/dist/lib/build-custom-route";
import nextConfig from "@/next.config";
import { WALLET_HOSTS, contentSecurityPolicy } from "@/lib/content-security";

type HeaderRule = { source: string; headers: { key: string; value: string }[] };

async function policiesFor(path: string) {
  const rules = (await nextConfig.headers!()) as HeaderRule[];
  return rules
    .filter((rule) => new RegExp(buildCustomRoute("header", rule).regex).test(path))
    .flatMap((rule) => rule.headers.filter((header) => header.key === "Content-Security-Policy").map((header) => header.value));
}

const directive = (policy: string, name: string) =>
  policy
    .split("; ")
    .find((part) => part.startsWith(`${name} `))
    ?.split(" ")
    .slice(1) ?? [];

describe("Content-Security-Policy", () => {
  // A browser keeps the policy of the page a visit started on; the site's in-app navigation never reloads it.
  // So the one page that needs a host can be reached from any other: every page carries the same policy.
  test.each(["/", "/nft", "/nft/some-artwork", "/nft/some-artwork/play", "/play", "/player/x", "/photography/fashion", "/g/client/key", "/api/media/list-public", "/admin", "/admin/sign-in", "/admin/nft", "/administrator"])(
    "%s gets the one policy, once",
    async (path) => {
      expect(await policiesFor(path)).toEqual([contentSecurityPolicy({ isDev: true })]);
    }
  );

  test("the wallet may reach the two Tezos nodes, Beacon's relays and WalletConnect", () => {
    const policy = contentSecurityPolicy({ isDev: false });
    expect(WALLET_HOSTS).toEqual([
      "https://rpc.shadownet.teztnets.com",
      "https://rpc.tzkt.io",
      ...Array.from({ length: 8 }, (_, i) => `https://beacon-node-${i + 1}.octez.io`),
      "wss://relay.walletconnect.org",
      "wss://relay.walletconnect.com",
      "https://verify.walletconnect.org",
      "https://verify.walletconnect.com",
      "https://pulse.walletconnect.org",
    ]);
    const connect = directive(policy, "connect-src");
    for (const host of WALLET_HOSTS) expect(connect).toContain(host);
    expect(directive(policy, "frame-src")).toEqual(
      expect.arrayContaining(["https://verify.walletconnect.org", "https://verify.walletconnect.com"])
    );
  });

  test("the wallet's hosts can connect, never run script", () => {
    const policy = contentSecurityPolicy({ isDev: false });
    expect(directive(policy, "script-src")).toEqual(["'self'", "'unsafe-inline'", "https://gc.zgo.at"]);
    for (const host of WALLET_HOSTS) expect(directive(policy, "script-src")).not.toContain(host);
  });

  test("an interactive artwork's page has its own policy, not the site's", async () => {
    expect(await policiesFor("/play/bafybeibyaywgkimlcfago4nmeov3hirnnl3vabdlrkjnhj332z4dg766su")).toEqual([]);
  });

  test("development only adds eval for the dev runtime and the hot-reload socket", () => {
    const dev = contentSecurityPolicy({ isDev: true });
    const live = contentSecurityPolicy({ isDev: false });
    expect(dev.replace(" 'unsafe-eval'", "").replace(" ws: http://localhost:*", "")).toBe(live);
  });
});
