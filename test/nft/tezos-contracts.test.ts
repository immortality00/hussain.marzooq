import { describe, expect, test } from "vitest";
import {
  BEACON_RELAY_NODES,
  chooseNetwork,
  explorerUrl,
  isContractAddress,
  isWalletAddress,
  objktTokenUrl,
  SERVICES,
  TEZOS_CONTRACTS,
  TOKEN_SYMBOL,
} from "@/lib/nft/tezos-contracts";

describe("Tezos contract constants", () => {
  test("are the addresses recorded for the tagged deployment", () => {
    expect(TEZOS_CONTRACTS).toEqual({
      network: "shadownet",
      tag: "tezos-shadownet-v6",
      payout: "KT1XoSkVVZVZFrrkCHNMDghGSeaRf6ar33Hn",
      collection: "KT1EHQxNvX3x6AZFswgsdKrBUdcQZFgTSdFs",
      sale: "KT1HjKRSG1RHakNzZctea8GCmB3m6LxHqKnX",
      offers: "KT1KvahtJiMQ4rYiex9n8tcLfVurdMVKPR44",
      creator: "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP",
      since: "2026-12-25T00:00:00Z",
      rpcUrls: ["https://rpc.shadownet.teztnets.com", "https://rpc.tzkt.io/shadownet"],
      tzktApi: "https://api.shadownet.tzkt.io",
      explorer: "https://shadownet.tzkt.io",
      objkt: "https://shadownet.objkt.com",
      objktData: "https://data.shadownet.objkt.com/v3/graphql",
      objktMarketplace: "KT1UErZCry4DLRwqwWon5tECgpKRaMfQ5yEP",
      wrappedTez: "KT1PyHgWFPc7ig1qTdREquR1tz16o9Vzh8Bc",
    });
    expect(TOKEN_SYMBOL).toBe("HART");
  });

  test("mainnet's services: the two nodes, TzKT and objkt", () => {
    expect(SERVICES.mainnet).toEqual({
      rpcUrls: ["https://rpc.tzbeta.net", "https://rpc.tzkt.io/mainnet"],
      tzktApi: "https://api.tzkt.io",
      explorer: "https://tzkt.io",
      objkt: "https://objkt.com",
      objktData: "https://data.objkt.com/v3/graphql",
      objktMarketplace: "KT1SwbTqhSKF6Pdokiu1K4Fpi17ahPPzmt1X",
      wrappedTez: "KT1TjnZYs5CGLbmV6yuW169P8Pnr9BiVwwjz",
    });
    // Two different companies' servers, or the second one would be down with the first.
    for (const { rpcUrls } of Object.values(SERVICES)) {
      expect(new URL(rpcUrls[0]).hostname).not.toBe(new URL(rpcUrls[1]).hostname);
      for (const url of rpcUrls) expect(url).toMatch(/^https:\/\/[^/]+(\/[a-z]+)?$/);
    }
  });

  test("a test setup can only ever ask for the test network, and a misspelt one stops the server", () => {
    expect(chooseNetwork(undefined, "mainnet")).toBe("mainnet");
    expect(chooseNetwork("", "mainnet")).toBe("mainnet");
    expect(chooseNetwork("shadownet", "mainnet")).toBe("shadownet");
    expect(() => chooseNetwork("shadwnet", "mainnet")).toThrow("NEXT_PUBLIC_TEZOS_NETWORK");
    expect(() => chooseNetwork("mainnet", "shadownet")).toThrow("NEXT_PUBLIC_TEZOS_NETWORK");
  });

  test("links and the wallet's relay servers", () => {
    expect(objktTokenUrl(3)).toBe("https://shadownet.objkt.com/tokens/KT1EHQxNvX3x6AZFswgsdKrBUdcQZFgTSdFs/3");
    expect(explorerUrl("oonA5Ux")).toBe("https://shadownet.tzkt.io/oonA5Ux");
    expect(BEACON_RELAY_NODES).toHaveLength(8);
    expect(BEACON_RELAY_NODES[0]).toBe("https://beacon-node-1.octez.io");
    expect(BEACON_RELAY_NODES[7]).toBe("https://beacon-node-8.octez.io");
  });

  test("each is a well-formed address of its kind, and all four contracts differ", () => {
    const { payout, collection, sale, offers, creator, objktMarketplace, wrappedTez } = TEZOS_CONTRACTS;
    for (const address of [payout, collection, sale, offers, objktMarketplace, wrappedTez]) expect(isContractAddress(address)).toBe(true);
    expect(isWalletAddress(creator)).toBe(true);
    expect(new Set([payout, collection, sale, offers]).size).toBe(4);
  });

  test("address checks refuse lookalikes", () => {
    expect(isContractAddress("tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP")).toBe(false);
    expect(isContractAddress("KT1MMHoyb2hmQet7FcSJ9UvMqDtXf8PEuyP")).toBe(false);
    expect(isContractAddress("KT1MMHoyb2hmQet7FcSJ9UvMqDtXf8PEuyPT ")).toBe(false);
    expect(isWalletAddress("tz5YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP")).toBe(false);
    expect(isWalletAddress("tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEs0P")).toBe(false);
  });
});
