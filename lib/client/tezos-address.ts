// An address's own checksum, checked the way Taquito checks it (its dApp checklist: validate before the
// wallet). The library comes with the wallet code, so it loads only when an address form is sent.

export async function addressChecksumError(address: string, kind: "wallet" | "contract"): Promise<string | null> {
  const { validateAddress, validateContractAddress, ValidationResult } = await import("@taquito/utils");
  const result = kind === "contract" ? validateContractAddress(address) : validateAddress(address);
  return result === ValidationResult.VALID ? null : "That address isn't valid: check it for a typo.";
}
