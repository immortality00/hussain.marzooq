import { describe, expect, test } from "vitest";
import {
  burnCall,
  controlVoteCalls,
  historyCall,
  minterCall,
  payoutVoteCall,
  registerCall,
  setSaleCall,
  transferCall,
} from "@/lib/nft/contract-calls";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";

const URI = "ipfs://bafkreifsop56ykvqvjuwu6wl3lscobxdvrqs66e73od3fv5xj4sgplbuqi";
const { collection, sale, payout } = TEZOS_CONTRACTS;

describe("contract calls", () => {
  test("a send moves the holder's copies of several artworks to one address in one call", () => {
    const from = "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP";
    const to = "tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq";
    expect(transferCall(from, to, [{ tokenId: 4, amount: 2 }, { tokenId: 6, amount: 1 }])).toEqual({
      contract: collection,
      entrypoint: "transfer",
      args: [{ from_: from, txs: [{ to_: to, token_id: "4", amount: "2" }, { to_: to, token_id: "6", amount: "1" }] }],
    });
  });

  test("a burn names the holder for every artwork", () => {
    const from = "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP";
    expect(burnCall(from, [{ tokenId: 4, amount: 1 }])).toEqual({
      contract: collection,
      entrypoint: "burn",
      args: [{ from_: from, token_id: "4", amount: "1" }],
    });
  });

  test("register sends the link as bytes and the floors in mutez", () => {
    expect(registerCall(URI, { cap: 1, mintEnd: null, floorMutez: 2_000_000, commercialFloorMutez: 20_000_000 })).toEqual({
      contract: collection,
      entrypoint: "register",
      args: {
        metadata_uri:
          "697066733a2f2f6261666b72656966736f703536796b7671766a75777536776c336c73636f6278647672717336366537336f6433667635786a347367706c62757169",
        cap: "1",
        mint_end: null,
        floor: "2000000",
        commercial_floor: "20000000",
      },
    });
    expect(registerCall(URI, { cap: null, mintEnd: "2026-12-01T10:00:00.000Z", floorMutez: 1, commercialFloorMutez: null }).args).toMatchObject({
      cap: null,
      mint_end: "2026-12-01T10:00:00.000Z",
      commercial_floor: null,
    });
  });

  test("a listing goes to the sale contract", () => {
    expect(setSaleCall(4, { priceMutez: 3_000_000, start: "2026-11-28T11:59:00.000Z", end: null, maxPerWallet: 1 })).toEqual({
      contract: sale,
      entrypoint: "set_sale",
      args: { token_id: "4", price: "3000000", start: "2026-11-28T11:59:00.000Z", end: null, max_per_wallet: "1" },
    });
  });

  test("history text and link travel as UTF-8 bytes", () => {
    expect(historyCall(4, "Paris — 2026", "https://hussain.art")).toMatchObject({
      contract: collection,
      entrypoint: "add_history",
      args: { token_id: "4", text: Buffer.from("Paris — 2026").toString("hex"), uri: Buffer.from("https://hussain.art").toString("hex") },
    });
    expect((historyCall(4, "x", null).args as { uri: unknown }).uri).toBeNull();
  });

  test("an admin or guardian change is voted on all three contracts in one approval", () => {
    const calls = controlVoteCalls("admin", "propose", "tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb");
    expect(calls.map((call) => call.contract)).toEqual([collection, sale, payout]);
    expect(calls.every((call) => call.entrypoint === "propose_admin" && call.args === "tz1cFy3ZB4Dnw8PaSNHjDbrCwbFbeiVKkJwb")).toBe(true);
    expect(controlVoteCalls("guardian", "accept", null).map((call) => call.entrypoint)).toEqual(["accept_guardian", "accept_guardian", "accept_guardian"]);
  });

  test("the payout wallet and minters live on one contract each", () => {
    expect(payoutVoteCall("accept", "edpkKEY")).toEqual({ contract: payout, entrypoint: "accept_payout", args: "edpkKEY" });
    expect(payoutVoteCall("cancel", "ignored")).toEqual({ contract: payout, entrypoint: "cancel_payout", args: null });
    expect(minterCall("remove", sale)).toEqual({ contract: collection, entrypoint: "remove_minter", args: sale });
  });
});
