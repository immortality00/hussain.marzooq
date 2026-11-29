import { describe, expect, test } from "vitest";
import { addressChecksumError } from "@/lib/client/tezos-address";

// Taquito's own checks (its dApp checklist: validate addresses before the wallet). Real Shadownet addresses.
describe("addressChecksumError", () => {
  test("real wallet and contract addresses pass", async () => {
    expect(await addressChecksumError("tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq", "wallet")).toBeNull();
    expect(await addressChecksumError("KT19Dsj3JFbFcAujxgmLSiTuT2TxH7WHqyJx", "contract")).toBeNull();
  });

  test("a typo breaks the checksum; a wallet is not a contract", async () => {
    expect(await addressChecksumError("tz1cmeU9i9W5AmpAjX6ZfdvU1G1MSxxRgLWq", "wallet")).toBe("That address isn't valid: check it for a typo.");
    expect(await addressChecksumError("tz1cmeU9HvazbHGnYQeEAoEX6UWiNToRgLWq", "contract")).toBe("That address isn't valid: check it for a typo.");
  });
});
