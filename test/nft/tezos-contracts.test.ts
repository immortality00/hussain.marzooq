import { describe, expect, test } from "vitest";
import {
  BEACON_RELAY_NODES,
  explorerUrl,
  isContractAddress,
  isWalletAddress,
  objktTokenUrl,
  TEZOS_CONTRACTS,
  TOKEN_SYMBOL,
} from "@/lib/nft/tezos-contracts";

describe("Tezos contract constants", () => {
  test("are the addresses recorded for the tagged deployment", () => {
    expect(TEZOS_CONTRACTS).toEqual({
      network: "shadownet",
      tag: "tezos-shadownet-v5",
      payout: "KT1MMHoyb2hmQet7FcSJ9UvMqDtXf8PEuyPT",
      collection: "KT1G7ND8UzBnK1Wiz19p2EJjnxQZEWQaUTbq",
      sale: "KT1EKqvJjAznCVBwkpbFKuTHxqCKeWQb5vwU",
      offers: "KT1THtX6ePLrr7HzmsMFNG1H7cHNxAzGfKeW",
      creator: "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP",
      rpcUrl: "https://rpc.shadownet.teztnets.com",
      tzktApi: "https://api.shadownet.tzkt.io",
      explorer: "https://shadownet.tzkt.io",
      objkt: "https://shadownet.objkt.com",
      objktData: "https://data.shadownet.objkt.com/v3/graphql",
      objktMarketplace: "KT1UErZCry4DLRwqwWon5tECgpKRaMfQ5yEP",
    });
    expect(TOKEN_SYMBOL).toBe("HART");
  });

  test("links and the wallet's relay servers", () => {
    expect(objktTokenUrl(3)).toBe("https://shadownet.objkt.com/tokens/KT1G7ND8UzBnK1Wiz19p2EJjnxQZEWQaUTbq/3");
    expect(explorerUrl("oonA5Ux")).toBe("https://shadownet.tzkt.io/oonA5Ux");
    expect(BEACON_RELAY_NODES).toHaveLength(8);
    expect(BEACON_RELAY_NODES[0]).toBe("https://beacon-node-1.octez.io");
    expect(BEACON_RELAY_NODES[7]).toBe("https://beacon-node-8.octez.io");
  });

  test("each is a well-formed address of its kind, and all four contracts differ", () => {
    const { payout, collection, sale, offers, creator, objktMarketplace } = TEZOS_CONTRACTS;
    for (const address of [payout, collection, sale, offers, objktMarketplace]) expect(isContractAddress(address)).toBe(true);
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
