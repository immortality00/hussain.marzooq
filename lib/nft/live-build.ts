import { TEZOS_CONTRACTS } from "./tezos-contracts";

/**
 * Why a build must not become hussain.art, or null. Only Netlify's production build is checked (NETLIFY and CONTEXT are
 * its own variables): a preview, CI and this Mac build with whatever they are given. Read by next.config.ts.
 */
export function liveBuildProblem(env: Record<string, string | undefined>, network = TEZOS_CONTRACTS.network): string | null {
  if (env.NETLIFY !== "true" || env.CONTEXT !== "production") return null;
  if (env.NEXT_PUBLIC_TEZOS_NETWORK) {
    return "NEXT_PUBLIC_TEZOS_NETWORK is set in Netlify's production. It is for test setups only: delete it there.";
  }
  // On mainnet the site sells: without its own id, Beacon pairs phones with a demo one meant for tests.
  if (network === "mainnet" && !env.NEXT_PUBLIC_REOWN_PROJECT_ID) {
    return "NEXT_PUBLIC_REOWN_PROJECT_ID is missing in Netlify's production: phone wallets can't connect without it.";
  }
  return null;
}
