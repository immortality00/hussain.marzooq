// The contracts' refusal codes (hussain-nft-contracts, tezos/contracts) in plain words.
// A wallet or Taquito error carries the code somewhere in its data; the first known one wins.

const WORDS: Record<string, string> = {
  NOT_ADMIN: "This wallet isn't the collection's admin.",
  NOT_ADMIN_OR_GUARDIAN: "This wallet is neither the admin nor the guardian.",
  NO_TEZ: "This action takes no tez.",
  NOT_IPFS: "The metadata link isn't in the form the contract accepts.",
  BAD_URI: "A link isn't in the form the contract accepts.",
  URI_USED: "This metadata is already registered.",
  FLOOR_ZERO: "A floor must be more than 0.",
  CAP_ZERO: "An edition needs at least one copy.",
  OPEN_EDITION_NEEDS_END: "An open edition needs an end.",
  END_IN_PAST: "The end has passed.",
  NOT_SINGLE: "Commercial rights are for single-copy artworks only.",
  UNKNOWN_TOKEN: "The contract doesn't know this artwork.",
  ALREADY_MINTED: "A copy already exists, so it can't be retired.",
  RETIRED: "This artwork is retired.",
  BAD_TEXT: "History text must be 1 to 500 bytes.",
  MAX_ZERO: "Copies per purchase must be at least 1.",
  END_BEFORE_START: "The sale must end after it starts.",
  BELOW_FLOOR: "The price is below this artwork's floor.",
  NO_SALE: "This artwork isn't listed.",
  NO_EDITION_VIEW: "The sale contract couldn't read the collection.",
  NO_COMMERCIAL_RIGHTS: "This artwork doesn't offer commercial rights.",
  HAS_COMMERCIAL_RIGHTS: "Its commercial rights are already sold.",
  BELOW_COMMERCIAL_FLOOR: "The commercial price is below its floor.",
  NO_COMMERCIAL_PRICE: "There's no commercial price set.",
  SAME_WALLET: "That wallet already has a role in the collection.",
  APPROVED: "A change of this kind is already approved: complete it or let it lapse first.",
  NOT_READY: "That change isn't ready yet.",
  ALREADY_MINTER: "That contract is already a minter.",
  NOT_MINTER: "That contract isn't a minter.",
  NOT_YOUR_KEY: "That key doesn't belong to this wallet.",
  SALES_PAUSED: "All sales are paused.",
  SALE_PAUSED: "This listing is paused.",
};

// Beacon's own refusals (@ecadlabs/beacon-core: a plain object, not an Error, whose message reads
// "[TYPE]:words"). UNKNOWN_ERROR is what Kukai sends when the contract refuses in its simulation:
// sendCalls asks the contract first, so a refusal is named before the wallet ever opens.
const BEACON_WORDS: Record<string, string> = {
  BROADCAST_ERROR: "The wallet couldn't send it to the network. Try again.",
  NETWORK_NOT_SUPPORTED: "The wallet isn't on this network.",
  NOT_GRANTED_ERROR: "The wallet didn't allow it.",
  NO_ADDRESS_ERROR: "The wallet has no account to use.",
  NO_PRIVATE_KEY_FOUND_ERROR: "The wallet has no key for this account.",
  PARAMETERS_INVALID_ERROR: "The wallet found the request invalid.",
  PEER_UNREACHABLE: "The wallet couldn't be reached. Open it and try again.",
  SIGNATURE_TYPE_NOT_SUPPORTED: "The wallet can't sign this.",
  TOO_MANY_OPERATIONS: "Too many calls for one approval.",
  TRANSACTION_INVALID_ERROR: "The node refused it.",
  UNKNOWN_ERROR: "The wallet stopped without saying why.",
};

// Taquito's own refusal of a parameter before anything is simulated or sent (michelson-encoder).
const BAD_ADDRESS = /AddressValidationError|Address is not valid|InvalidAddressError/;

const CANCELLED = /abort|reject|declin|cancel|denied/i;

const record = (value: unknown) => (value && typeof value === "object" ? (value as Record<string, unknown>) : null);

function messageOf(error: unknown): string {
  if (typeof error === "string") return error;
  const message = record(error)?.message;
  return typeof message === "string" ? message : "";
}

/** The error's name and message, and with them everything it carries (where a contract's code sits). */
function textOf(error: unknown): { head: string; all: string } {
  if (typeof error === "string") return { head: error, all: error };
  const source = record(error);
  if (!source) return { head: "", all: "" };
  // An Error's name and message are not enumerable, so JSON alone would drop them.
  const head = `${typeof source.name === "string" ? source.name : ""} ${messageOf(error)}`;
  try {
    return { head, all: `${head} ${JSON.stringify(source.errors ?? source.data ?? source) ?? ""}` };
  } catch {
    return { head, all: head };
  }
}

export type ChainFailure = { cancelled: boolean; text: string };

/** Why a wallet operation failed, in words; `cancelled` when you said no in the wallet. */
export function chainFailure(error: unknown): ChainFailure {
  const { head, all } = textOf(error);
  for (const [code, words] of Object.entries(WORDS)) {
    if (new RegExp(`\\b${code}\\b`).test(all)) return { cancelled: false, text: words };
  }
  if (BAD_ADDRESS.test(head)) return { cancelled: false, text: "That address isn't valid: check it for a typo." };
  // Only the error's own words: an entrypoint named in its data (cancel_admin) is not a refusal.
  if (CANCELLED.test(head)) return { cancelled: true, text: "You cancelled it in the wallet." };
  const beacon = /^\[([A-Z_]+)\]:/.exec(messageOf(error))?.[1];
  if (beacon && BEACON_WORDS[beacon]) return { cancelled: false, text: BEACON_WORDS[beacon] };
  const message = messageOf(error).trim();
  if (!message) return { cancelled: false, text: "The wallet gave no reason." };
  const cut = message.slice(0, 200).replace(/\.$/, "");
  return { cancelled: false, text: `${cut.charAt(0).toUpperCase()}${cut.slice(1)}.` };
}

/**
 * The contract itself refused it (a FAILWITH in the node's simulation, Taquito's TezosOperationError):
 * what sendCalls stops on before the wallet opens. Anything else in a simulation (a node that can't be
 * reached, a balance too low for the fee) is left to the wallet's own check.
 */
export function isContractRefusal(error: unknown): boolean {
  const source = record(error);
  if (!source || source.name !== "TezosOperationError" || !Array.isArray(source.errors)) return false;
  return source.errors.some((entry) => typeof record(entry)?.id === "string" && String(record(entry)?.id).endsWith("script_rejected"));
}
