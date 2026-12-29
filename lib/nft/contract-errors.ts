import { TEZOS_CONTRACTS } from "./tezos-contracts";

// The contracts' refusal codes (hussain-nft-contracts, tezos/contracts) in plain words.
// A wallet or Taquito error carries the code somewhere in its data; the first known one wins.

const WORDS: Record<string, string> = {
  NOT_ADMIN: "This wallet isn't the collection's admin.",
  NOT_ADMIN_OR_GUARDIAN: "This wallet is neither the admin nor the guardian.",
  NO_TEZ: "This action takes no tez.",
  NOT_IPFS: "The metadata link isn't in the form the contract accepts.",
  BAD_URI: "A link isn't in the form the contract accepts.",
  URI_USED: "An artwork with this metadata is already minted.",
  FLOOR_ZERO: "A floor must be more than 0.",
  CAP_ZERO: "An edition needs at least one copy.",
  OPEN_EDITION_NEEDS_END: "An open edition needs an end.",
  END_IN_PAST: "The end has passed.",
  NOT_SINGLE: "Commercial rights are for single-copy artworks only.",
  UNKNOWN_TOKEN: "The contract doesn't know this artwork.",
  ALREADY_SOLD: "A copy has sold, so it can't be retired: close the edition instead.",
  RETIRED: "This artwork is retired.",
  CLOSED: "This edition is closed.",
  BAD_TEXT: "History text must be 1 to 500 bytes.",
  MAX_ZERO: "Copies per wallet must be at least 1.",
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
  ALREADY_MINTER: "That contract is already one of your sellers.",
  NOT_MINTER: "That contract isn't one of your sellers.",
  NOT_YOUR_KEY: "That key doesn't belong to this wallet.",
  SALES_PAUSED: "All sales are paused.",
  SALE_PAUSED: "This listing is paused.",
  // A purchase (the collection's buy and the sale's record behind it, sale.buy_commercial_rights).
  NOT_SELLER: "That contract isn't one of the collection's sale contracts.",
  NOT_COLLECTION: "Only the collection can record a purchase.",
  NO_RECORD: "The collection can't reach the sale contract.",
  NOT_STARTED: "This sale hasn't started yet.",
  SALE_ENDED: "This sale has ended.",
  MINTING_ENDED: "This edition has ended.",
  EDITION_FULL: "Sold out.",
  BAD_QUANTITY: "That number of copies can't be bought.",
  WALLET_LIMIT: "This wallet has bought as many copies as the listing allows.",
  WRONG_AMOUNT: "The price has just changed.",
  BAD_RECIPIENT: "This wallet can't receive the artwork.",
  ZERO_AMOUNT: "At least one copy is needed.",
  NOT_HOLDER: "Only the wallet holding this artwork can buy its commercial rights.",
  NO_RIGHTS_ENTRYPOINT: "The sale can't reach the collection.",
  NO_PAYOUT: "The collection can't reach the payout contract.",
  // Sending and burning copies (the collection's FA2 transfer and burn).
  FA2_INSUFFICIENT_BALANCE: "This wallet doesn't hold that many copies.",
  FA2_NOT_OWNER: "Only the wallet holding the copies can burn them.",
  FA2_NOT_OPERATOR: "This wallet can't move those copies.",
  FA2_TOKEN_UNDEFINED: "The contract doesn't know this artwork.",
  FA2_TX_DENIED: "Transfers are switched off.",
  // Offers (the offers contract, NFT3i).
  NOT_A_WALLET: "Only a wallet can make an offer, not a contract.",
  BAD_EXPIRY: "An offer must end within 31 days.",
  NO_OFFER: "That offer has already ended.",
  OFFER_EXPIRED: "That offer has expired.",
  NOT_EXPIRED: "That offer hasn't expired yet.",
  NOT_MAKER: "Only the wallet that made the offer can withdraw it.",
  OWN_OFFER: "That's this wallet's own offer.",
  NO_ROYALTY: "Its royalty for offers isn't recorded yet.",
  ROYALTY_SET: "Its royalty for offers is already recorded.",
  BAD_ROYALTY: "A royalty can be at most 25%.",
  NOT_OURS: "That purchase isn't the offers contract's.",
  // An offer made on objkt, accepted here (NFT3k): its marketplace's codes, and its wrapped tez's.
  M_ITEM_NO_EXIST: "That offer has already ended.",
  M_EXPIRED: "That offer has expired.",
  M_NO_SELF_FULFILL: "That's this wallet's own offer.",
  M_ONLY_TARGET: "That offer is for another wallet.",
  "FA1\\.2_InsufficientBalance": "The wallet that made the offer no longer has the oXTZ for it.",
  "FA1\\.2_NotAllowed": "The wallet that made the offer no longer lets objkt take the oXTZ for it.",
};
// The marketplace fails with the bare number 417 when `fulfill_offer` names an offer it doesn't hold (simulated on
// Shadownet, 2026-12-29). His own contracts can fail with bare numbers too: only read so when objkt's contract said it.
const NO_SUCH_OFFER = /"int":"417"/;

// What a collector reads instead, where the admin's words name an admin's task.
const COLLECTOR_WORDS: Record<string, string> = {
  NO_SALE: "This artwork isn't on sale right now.",
  SALES_PAUSED: "Sales are paused right now.",
  SALE_PAUSED: "This sale is paused.",
  RETIRED: "This artwork is no longer available.",
  UNKNOWN_TOKEN: "This artwork isn't on the chain.",
  WALLET_LIMIT: "This wallet has collected as many copies as one wallet may.",
  NO_COMMERCIAL_PRICE: "Its commercial rights aren't on sale right now.",
  HAS_COMMERCIAL_RIGHTS: "Its commercial rights are already sold.",
  NOT_MINTER: "Sales are closed right now.",
  NOT_SELLER: "Sales are closed right now.",
  NO_RECORD: "Sales are closed right now.",
  NO_EDITION_VIEW: "The sale can't read the collection right now.",
  NO_RIGHTS_ENTRYPOINT: "Sales are closed right now.",
  NO_PAYOUT: "Sales are closed right now.",
  BELOW_FLOOR: "That's below the lowest price this artwork can sell for.",
  NO_ROYALTY: "Collectors can't accept offers on this artwork yet.",
};

// A collector's listing bought through objkt's marketplace (v6.2's own codes, and the collection's transfer of the
// seller's copy behind it): read from the buyer's side.
const RESALE_WORDS: Record<string, string> = {
  M_ITEM_NO_EXIST: "This listing has sold or been taken down.",
  M_TEZ_AMOUNT_MISMATCH: "The listing's price has just changed.",
  M_NOT_STARTED: "This listing hasn't started yet.",
  M_EXPIRED: "This listing has expired.",
  M_NO_SELF_FULFILL: "This is your own listing.",
  M_ONLY_TARGET: "This listing is reserved for another wallet.",
  FA2_INSUFFICIENT_BALANCE: "The seller no longer holds that many copies.",
  FA2_NOT_OPERATOR: "The seller no longer lets objkt sell it.",
  FA2_NOT_OWNER: "The seller no longer holds it.",
};
// objkt's v6.2 fails with the bare number 625 when `fulfill_ask` names an ask it doesn't hold (its `asks` lookup;
// simulated on Shadownet, 2026-12-14): sold in full or taken down since the site read it.
const NO_SUCH_ASK = /"int":"625"/;

// The node refusing the operation because the wallet can't pay for it (the tez sent, the fee or the storage).
const BALANCE_SHORT = /balance_too_low|subtraction_underflow|empty_implicit_contract|cannot_pay_storage_fee/;
const BALANCE_WORDS = "This wallet doesn't hold enough tez for it, network cost included.";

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

/** The site itself stopped it before the wallet opened, with its own words (an offer still holding tez, NFT3i): never
 * read as a cancel, whatever the words say. */
export class SiteRefusal extends Error {}

/** The wallet's connection is gone, found before anything was sent: ended in the wallet, or run out (a week for an app). */
export class WalletGone extends SiteRefusal {
  constructor() {
    super("Connect your wallet again.");
  }
}

/** Who reads it: the admin, or a collector on the NFT page — buying from the sale or from another collector's
 * listing (some refusals read differently there). */
export type FailureAudience = "admin" | "collector" | "resale";

/** Why a wallet operation failed, in words; `cancelled` when you said no in the wallet. */
export function chainFailure(error: unknown, audience: FailureAudience = "admin"): ChainFailure {
  if (error instanceof SiteRefusal) return { cancelled: false, text: error.message };
  const { head, all } = textOf(error);
  if (audience === "resale") {
    for (const [code, words] of Object.entries(RESALE_WORDS)) {
      if (new RegExp(`\\b${code}\\b`).test(all)) return { cancelled: false, text: words };
    }
    if (NO_SUCH_ASK.test(all)) return { cancelled: false, text: RESALE_WORDS.M_ITEM_NO_EXIST };
  }
  if (NO_SUCH_OFFER.test(all) && all.includes(TEZOS_CONTRACTS.objktMarketplace)) return { cancelled: false, text: WORDS.M_ITEM_NO_EXIST! };
  for (const [code, words] of Object.entries(WORDS)) {
    if (new RegExp(`\\b${code}\\b`).test(all)) {
      return { cancelled: false, text: (audience !== "admin" && COLLECTOR_WORDS[code]) || words };
    }
  }
  if (BALANCE_SHORT.test(all)) return { cancelled: false, text: BALANCE_WORDS };
  // Beacon's own error response, a bare message ({ type: "error", errorType }): what it rejects with when its
  // window is closed (ABORTED_ERROR), carrying no words of its own.
  const errorType = record(error)?.errorType;
  if (errorType === "ABORTED_ERROR") return { cancelled: true, text: "You cancelled it in the wallet." };
  if (typeof errorType === "string" && BEACON_WORDS[errorType]) return { cancelled: false, text: BEACON_WORDS[errorType] };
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
  return operationErrorIds(error).some((id) => id.endsWith("script_rejected"));
}

/** The node's simulation says the wallet can't pay: stop before the wallet opens, as for a contract refusal. */
export function isBalanceShort(error: unknown): boolean {
  return operationErrorIds(error).some((id) => BALANCE_SHORT.test(id));
}

function operationErrorIds(error: unknown): string[] {
  const source = record(error);
  if (!source || source.name !== "TezosOperationError" || !Array.isArray(source.errors)) return [];
  return source.errors.map((entry) => record(entry)?.id).filter((id): id is string => typeof id === "string");
}

/**
 * Which of several calls sent together the contracts refused, counted among the group's transactions (a wallet's
 * very first operation carries a reveal in front, which isn't one of them): the one whose own result failed, or
 * one of whose internal calls failed (the sale refusing the collection's record of a purchase). The node's simulation
 * marks the others backtracked or skipped. Null when it can't be told.
 */
export function refusedCallIndex(error: unknown): number | null {
  const source = record(error);
  if (!source || source.name !== "TezosOperationError" || !Array.isArray(source.operationsWithResults)) return null;
  const transactions = source.operationsWithResults.filter((content) => record(content)?.kind === "transaction");
  const index = transactions.findIndex((content) => {
    const metadata = record(record(content)?.metadata);
    if (record(metadata?.operation_result)?.status === "failed") return true;
    const internal = Array.isArray(metadata?.internal_operation_results) ? metadata.internal_operation_results : [];
    return internal.some((entry) => record(record(entry)?.result)?.status === "failed");
  });
  return index >= 0 ? index : null;
}
