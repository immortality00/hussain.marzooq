import { afterEach, describe, expect, test, vi } from "vitest";

// Where minting and buying are open. Mainnet is real money and permanent: a server on a test database never opens it.

const contracts = vi.hoisted(() => ({ network: "shadownet" }));
vi.mock("@/lib/nft/tezos-contracts", async (original) => {
  const real = await original<typeof import("@/lib/nft/tezos-contracts")>();
  return { ...real, TEZOS_CONTRACTS: { ...real.TEZOS_CONTRACTS, get network() { return contracts.network; } } };
});

import { mintingOpen } from "@/lib/server/nft-collection";

const openOn = (network: string, database: string, testMinting = "") => {
  contracts.network = network;
  vi.stubEnv("MONGODB_DB_NAME", database);
  vi.stubEnv("NFT_TEST_MINTING", testMinting);
  return mintingOpen();
};

afterEach(() => vi.unstubAllEnvs());

describe("where minting and buying are open", () => {
  test("on mainnet: hussain.art's own database, with no setting to remember", () => {
    expect(openOn("mainnet", "hm_visuals")).toBe(true);
    expect(openOn("mainnet", "")).toBe(true); // unset in Netlify: the live database is the default
  });

  test("on mainnet a test database never opens it, whatever the server was started with", () => {
    for (const database of ["hm_visuals_e2e", "hm_visuals_test"]) {
      expect(openOn("mainnet", database)).toBe(false);
      expect(openOn("mainnet", database, "1")).toBe(false);
    }
  });

  test("on a test network: only where NFT_TEST_MINTING=1", () => {
    expect(openOn("shadownet", "hm_visuals")).toBe(false);
    expect(openOn("shadownet", "hm_visuals_e2e")).toBe(false);
    expect(openOn("shadownet", "hm_visuals_e2e", "1")).toBe(true);
  });
});
