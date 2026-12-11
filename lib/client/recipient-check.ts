import { checkRecipient } from "@/lib/client/nft-public-api";
import { addressChecksumError } from "@/lib/client/tezos-address";
import { isContractAddress } from "@/lib/nft/tezos-contracts";
import { recipientCheckRefusal, recipientRefusal, recipientWarnings, type RecipientCheck } from "@/lib/nft/send-address";

/** A recipient refused before the wallet opens, or ready to show back with what the chain says about it. */
export type RecipientVerdict =
  | { ok: false; text: string }
  | { ok: true; address: string; check: RecipientCheck; warnings: string[] };

/**
 * Every check a recipient passes before copies are sent to it, in order: its text (an entrypoint, the collection's
 * contracts, the burn address, the sender itself), its checksum, then the chain through the site (a lookalike of an
 * address the sender has sent to is refused; a contract or an address never used is a warning).
 */
export async function verifyRecipient(sender: string, value: string): Promise<RecipientVerdict> {
  const refusal = recipientRefusal(value, sender);
  if (refusal) return { ok: false, text: refusal };
  const address = value.trim();
  const checksum = await addressChecksumError(address, isContractAddress(address) ? "contract" : "wallet");
  if (checksum) return { ok: false, text: checksum };
  const check = await checkRecipient(sender, address);
  const lookalike = recipientCheckRefusal(check);
  if (lookalike) return { ok: false, text: lookalike };
  return { ok: true, address, check, warnings: recipientWarnings(check) };
}
