import { describe, expect, test } from "vitest";
import { chainFailure, isBalanceShort, isContractRefusal } from "@/lib/nft/contract-errors";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";

describe("chainFailure", () => {
  test("names a contract refusal found anywhere in the error", () => {
    expect(chainFailure(new Error('{"with":{"string":"BELOW_FLOOR"}}'))).toEqual({ cancelled: false, text: "The price is below this artwork's floor." });
    expect(chainFailure(Object.assign(new Error("failed"), { errors: [{ with: { string: "URI_USED" } }] })).text).toBe(
      "An artwork with this metadata is already minted."
    );
    expect(chainFailure({ data: [{ with: { string: "NOT_ADMIN" } }] }).text).toBe("This wallet isn't the collection's admin.");
  });

  test("a code inside a longer one is not mistaken for it", () => {
    expect(chainFailure(new Error("NOT_ADMIN_OR_GUARDIAN")).text).toBe("This wallet is neither the admin nor the guardian.");
  });

  test("objkt's marketplace, accepting an offer: its bare 417 is an offer that ended, and only there", () => {
    const refused = (contract: string) => Object.assign(new Error("(temporary) proto.script_rejected"), { errors: [{ contract_handle: contract }, { with: { int: "417" } }] });
    expect(chainFailure(refused(TEZOS_CONTRACTS.objktMarketplace)).text).toBe("That offer has already ended.");
    expect(chainFailure(refused(TEZOS_CONTRACTS.collection)).text).not.toBe("That offer has already ended.");
    const short = Object.assign(new Error("x"), { errors: [{ with: { string: "FA1.2_InsufficientBalance" } }] });
    expect(chainFailure(short).text).toMatch(/oXTZ/);
  });

  test("a refusal in the wallet reads as cancelled", () => {
    expect(chainFailure(Object.assign(new Error("The action was aborted by the user."), { name: "AbortedBeaconError" }))).toEqual({
      cancelled: true,
      text: "You cancelled it in the wallet.",
    });
  });

  test("anything else keeps its own message, cut short", () => {
    expect(chainFailure(new Error("Network down."))).toEqual({ cancelled: false, text: "Network down." });
    expect(chainFailure(new Error("x".repeat(500))).text.length).toBeLessThanOrEqual(201);
    expect(chainFailure(null).text).toBe("The wallet gave no reason.");
    expect(chainFailure(new Error("failed to fetch")).text).toBe("Failed to fetch.");
  });
});

// @ecadlabs/beacon-core's errors are plain objects (BeaconError implements Error, it doesn't extend it).
const beacon = (name: string, type: string, description: string, data?: unknown) => ({
  name,
  title: "Error",
  message: `[${type}]:${description}`,
  description,
  ...(data === undefined ? {} : { data }),
});

describe("Beacon's errors", () => {
  test("Kukai's answer to a refused operation names nothing: say so, in words", () => {
    expect(chainFailure(beacon("UnknownBeaconError", "UNKNOWN_ERROR", "An unknown error occured. Please try again or report it to a developer."))).toEqual({
      cancelled: false,
      text: "The wallet stopped without saying why.",
    });
  });

  test("a refusal in the wallet, and the node's refusal carrying the contract's code", () => {
    expect(chainFailure(beacon("AbortedBeaconError", "ABORTED_ERROR", "The action was aborted by the user.")).cancelled).toBe(true);
    const invalid = beacon("TransactionInvalidBeaconError", "TRANSACTION_INVALID_ERROR", "The transaction is invalid and the node did not accept it.", [
      { kind: "temporary", id: "proto.023-PtSeouLo.michelson_v1.script_rejected", with: { string: "SAME_WALLET" } },
    ]);
    expect(chainFailure(invalid).text).toBe("That wallet already has a role in the collection.");
    expect(chainFailure(beacon("TransactionInvalidBeaconError", "TRANSACTION_INVALID_ERROR", "The transaction is invalid.", [])).text).toBe("The node refused it.");
    expect(chainFailure(beacon("BroadcastBeaconError", "BROADCAST_ERROR", "The transaction could not be broadcast.")).text).toBe(
      "The wallet couldn't send it to the network. Try again."
    );
  });

  test("closing Beacon's own window: its bare error response reads as cancelled", () => {
    // @ecadlabs/beacon-dapp DAppClient.createAbortedError: no name, no message.
    const closed = { type: "error", id: "", senderId: "", version: "2", errorType: "ABORTED_ERROR" };
    expect(chainFailure(closed)).toEqual({ cancelled: true, text: "You cancelled it in the wallet." });
    expect(chainFailure(closed, "collector").cancelled).toBe(true);
    expect(chainFailure({ type: "error", errorType: "NOT_GRANTED_ERROR" }).text).toBe("The wallet didn't allow it.");
  });

  test("an address with a typo, refused by Taquito before anything is simulated", () => {
    const typo = Object.assign(new Error('[0] Address is not valid: "tz1cmeU9i9W5AmpAjX6ZfdvU1G1MSxxRgLWq"'), { name: "AddressValidationError" });
    expect(chainFailure(typo)).toEqual({ cancelled: false, text: "That address isn't valid: check it for a typo." });
  });

  test("an entrypoint named in the error's data is not a refusal in the wallet", () => {
    const failure = chainFailure(Object.assign(new Error("(temporary) proto.gas_exhausted.operation"), { errors: [{ entrypoint: "cancel_admin" }] }));
    expect(failure.cancelled).toBe(false);
  });
});

describe("isContractRefusal", () => {
  const operationError = (id: string) => Object.assign(new Error("SAME_WALLET"), { name: "TezosOperationError", errors: [{ kind: "temporary", id }] });

  test("only the contract's own FAILWITH stops a call before the wallet opens", () => {
    expect(isContractRefusal(operationError("proto.023-PtSeouLo.michelson_v1.script_rejected"))).toBe(true);
    expect(isContractRefusal(operationError("proto.023-PtSeouLo.contract.balance_too_low"))).toBe(false);
    expect(isContractRefusal(new Error("Http error response: (500)"))).toBe(false);
    expect(isContractRefusal(beacon("UnknownBeaconError", "UNKNOWN_ERROR", "Unknown."))).toBe(false);
    expect(isContractRefusal(null)).toBe(false);
  });
});

describe("a purchase's refusals", () => {
  const refused = (code: string) => new Error(`{"with":{"string":"${code}"}}`);

  test("each refusal on the buy path has its words", () => {
    expect(chainFailure(refused("EDITION_FULL")).text).toBe("Sold out.");
    expect(chainFailure(refused("NOT_STARTED")).text).toBe("This sale hasn't started yet.");
    expect(chainFailure(refused("SALE_ENDED")).text).toBe("This sale has ended.");
    expect(chainFailure(refused("MINTING_ENDED")).text).toBe("This edition has ended.");
    expect(chainFailure(refused("BAD_QUANTITY")).text).toBe("That number of copies can't be bought.");
    expect(chainFailure(refused("WALLET_LIMIT")).text).toBe("This wallet has bought as many copies as the listing allows.");
    expect(chainFailure(refused("WALLET_LIMIT"), "collector").text).toBe("This wallet has collected as many copies as one wallet may.");
    expect(chainFailure(refused("WRONG_AMOUNT")).text).toBe("The price has just changed.");
    expect(chainFailure(refused("NOT_HOLDER")).text).toBe("Only the wallet holding this artwork can buy its commercial rights.");
    // v4: the collection's buy names the sale contract, which records the purchase; a closed edition sells nothing.
    expect(chainFailure(refused("CLOSED")).text).toBe("This edition is closed.");
    expect(chainFailure(refused("NOT_SELLER")).text).toBe("That contract isn't one of the collection's sale contracts.");
    expect(chainFailure(refused("NO_RECORD")).text).toBe("The collection can't reach the sale contract.");
    expect(chainFailure(refused("ALREADY_SOLD")).text).toBe("A copy has sold, so it can't be retired: close the edition instead.");
  });

  test("a collector reads a refusal in a collector's words; the admin keeps the admin's", () => {
    expect(chainFailure(refused("NO_SALE"), "collector").text).toBe("This artwork isn't on sale right now.");
    expect(chainFailure(refused("NO_SALE")).text).toBe("This artwork isn't listed.");
    expect(chainFailure(refused("SALES_PAUSED"), "collector").text).toBe("Sales are paused right now.");
    expect(chainFailure(refused("NOT_MINTER"), "collector").text).toBe("Sales are closed right now.");
    expect(chainFailure(refused("NOT_SELLER"), "collector").text).toBe("Sales are closed right now.");
    expect(chainFailure(refused("NO_RECORD"), "collector").text).toBe("Sales are closed right now.");
    expect(chainFailure(refused("CLOSED"), "collector").text).toBe("This edition is closed.");
    // A code with no collector wording reads the same for both.
    expect(chainFailure(refused("EDITION_FULL"), "collector").text).toBe("Sold out.");
  });

  test("a wallet that can't pay is named, before the wallet opens", () => {
    const short = Object.assign(new Error("(temporary) proto.023-PtSeouLo.contract.balance_too_low"), {
      name: "TezosOperationError",
      errors: [{ kind: "temporary", id: "proto.023-PtSeouLo.contract.balance_too_low" }],
    });
    expect(isBalanceShort(short)).toBe(true);
    expect(isContractRefusal(short)).toBe(false);
    expect(chainFailure(short, "collector").text).toBe("This wallet doesn't hold enough tez for it, network cost included.");
    const storage = Object.assign(new Error("x"), { name: "TezosOperationError", errors: [{ id: "proto.023-PtSeouLo.fees.cannot_pay_storage_fee" }] });
    expect(isBalanceShort(storage)).toBe(true);
    expect(isBalanceShort(new Error("balance_too_low"))).toBe(false);
  });
});
