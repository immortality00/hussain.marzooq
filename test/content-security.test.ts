import { describe, expect, test } from "vitest";
import { buildCustomRoute } from "next/dist/lib/build-custom-route";
import nextConfig from "@/next.config";
import { ADMIN_WALLET_HOSTS, contentSecurityPolicy } from "@/lib/content-security";

type HeaderRule = { source: string; headers: { key: string; value: string }[] };

async function policiesFor(path: string) {
  const rules = (await nextConfig.headers!()) as HeaderRule[];
  return rules
    .filter((rule) => new RegExp(buildCustomRoute("header", rule).regex).test(path))
    .flatMap((rule) => rule.headers.filter((header) => header.key === "Content-Security-Policy").map((header) => header.value));
}

describe("Content-Security-Policy", () => {
  test("only admin pages may reach the wallet's hosts", () => {
    const admin = contentSecurityPolicy({ isDev: false, admin: true });
    const site = contentSecurityPolicy({ isDev: false, admin: false });
    expect(ADMIN_WALLET_HOSTS).toEqual(["https://rpc.shadownet.teztnets.com", ...Array.from({ length: 8 }, (_, i) => `https://beacon-node-${i + 1}.octez.io`)]);
    for (const host of ADMIN_WALLET_HOSTS) {
      expect(admin).toContain(host);
      expect(site).not.toContain(host);
    }
    expect(admin.replace(` ${ADMIN_WALLET_HOSTS.join(" ")}`, "")).toBe(site);
  });

  test.each(["/", "/nft", "/photography/fashion", "/administrator", "/g/client/key", "/api/media/list-public"])(
    "%s gets the public policy, once",
    async (path) => {
      expect(await policiesFor(path)).toEqual([contentSecurityPolicy({ isDev: true, admin: false })]);
    }
  );

  test.each(["/admin", "/admin/", "/admin/sign-in", "/admin/nft", "/admin/media/list"])("%s gets the admin policy, once", async (path) => {
    expect(await policiesFor(path)).toEqual([contentSecurityPolicy({ isDev: true, admin: true })]);
  });
});
