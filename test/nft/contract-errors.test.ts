import { describe, expect, test } from "vitest";
import { chainFailure, isContractRefusal } from "@/lib/nft/contract-errors";

describe("chainFailure", () => {
  test("names a contract refusal found anywhere in the error", () => {
    expect(chainFailure(new Error('{"with":{"string":"BELOW_FLOOR"}}'))).toEqual({ cancelled: false, text: "The price is below this artwork's floor." });
    expect(chainFailure(Object.assign(new Error("failed"), { errors: [{ with: { string: "URI_USED" } }] })).text).toBe(
      "This metadata is already registered."
    );
    expect(chainFailure({ data: [{ with: { string: "NOT_ADMIN" } }] }).text).toBe("This wallet isn't the collection's admin.");
  });

  test("a code inside a longer one is not mistaken for it", () => {
    expect(chainFailure(new Error("NOT_ADMIN_OR_GUARDIAN")).text).toBe("This wallet is neither the admin nor the guardian.");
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
