import { afterEach, describe, expect, test, vi } from "vitest";
import { liveBuildProblem } from "@/lib/nft/live-build";

afterEach(() => vi.unstubAllEnvs());

const LIVE = { NETLIFY: "true", CONTEXT: "production", NEXT_PUBLIC_REOWN_PROJECT_ID: "id" };

describe("a build of hussain.art", () => {
  test("is fine with the live network and the phone wallets' id", () => {
    expect(liveBuildProblem(LIVE, "mainnet")).toBeNull();
  });

  test("stops when a test setup's network reached Netlify's production", () => {
    expect(liveBuildProblem({ ...LIVE, NEXT_PUBLIC_TEZOS_NETWORK: "shadownet" }, "mainnet")).toContain("NEXT_PUBLIC_TEZOS_NETWORK");
    expect(liveBuildProblem({ ...LIVE, NEXT_PUBLIC_TEZOS_NETWORK: "shadownet" }, "shadownet")).toContain("NEXT_PUBLIC_TEZOS_NETWORK");
  });

  test("stops on mainnet without the phone wallets' id; not needed while nothing is sold", () => {
    const without = { NETLIFY: "true", CONTEXT: "production" };
    expect(liveBuildProblem(without, "mainnet")).toContain("NEXT_PUBLIC_REOWN_PROJECT_ID");
    expect(liveBuildProblem(without, "shadownet")).toBeNull();
  });

  test("next.config.ts itself refuses such a build", async () => {
    vi.resetModules();
    vi.stubEnv("NETLIFY", "true");
    vi.stubEnv("CONTEXT", "production");
    vi.stubEnv("NEXT_PUBLIC_TEZOS_NETWORK", "shadownet");
    await expect(import("@/next.config")).rejects.toThrow("NEXT_PUBLIC_TEZOS_NETWORK is set in Netlify's production");
  });

  test("previews, CI and this Mac are never stopped", () => {
    expect(liveBuildProblem({ NEXT_PUBLIC_TEZOS_NETWORK: "shadownet" }, "shadownet")).toBeNull();
    expect(liveBuildProblem({ NETLIFY: "true", CONTEXT: "deploy-preview" }, "mainnet")).toBeNull();
  });
});
