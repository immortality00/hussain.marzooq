import type { NftFocus } from "@/lib/admin-links";
import { capitalize, cut, dubaiDay, dubaiTime, type WatchLink } from "@/lib/watch-message";
import { explorerUrl, shortWallet } from "../tezos-contracts";

// What the alerts about the four contracts are written from, and the words they share. Each alert says what happened with
// the artwork's name, who did it, what it means, and what to do when something must be done — never a contract's own
// terms (Hussain, 2026-12-25: "improve all the notifications wording and make them clear").

/** An event as the watch reads it from TzKT. */
export type ContractEvent = {
  id: number;
  level: number;
  timestamp: string;
  contract: string;
  tag: string;
  payload: unknown;
  transactionId: number | null;
};

/** A contract that isn't the site's: what it calls itself (a contract can say anything), who made it and when. */
export type ContractFacts = { name: string | null; maker: string | null; since: string | null };

/** A token royalties can arrive in, other than tez. */
export type TokenFacts = { name: string | null; symbol: string | null; decimals: number };

export type WatchAlertContext = {
  /** Each transaction's operation hash and the wallet that signed it. */
  origins: Map<number, { hash: string; signer: string | null }>;
  /** Who a known address is: "your admin wallet", "your sale contract". */
  names: Map<string, string>;
  /** Each artwork's name, by token id. */
  titles: Map<string, string>;
  /** Each artwork's item in the media library, by token id. */
  mediaIds?: Map<string, string>;
  /** The contracts named in the events that aren't the site's, by address. */
  contracts?: Map<string, ContractFacts>;
  /** The tokens royalties arrived in, by `tokenKey`. */
  tokens?: Map<string, TokenFacts>;
  /** The site's own contracts whose sales are paused now, and every contract allowed to sell now: what a message says
   * collectors can do is true when he reads it. Not known: taken as open. */
  paused?: Set<string>;
  sellers?: Set<string>;
};

/** One thing told: a message of its own, or a line of a message about several. */
export type Told = {
  /** What happened, in a few words, with the artwork's name. */
  title: string;
  /** Who, how much, what it means, what to do. */
  text: string;
  /** The same in one sentence, for a message about several things; else the title and the text. */
  line?: string;
  /** For the email alone. */
  more?: string[];
  links?: WatchLink[];
  /** Where it shows on the Collections page. */
  place?: NftFocus;
};

export const record = (value: unknown) =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
export const text = (value: unknown) => (typeof value === "string" ? value : "");
export const count = (value: unknown) => (typeof value === "string" && /^\d+$/.test(value) ? Number(value) : 0);
export const later = (timestamp: string, ms: number) => dubaiTime(new Date(timestamp).getTime() + ms);

/** Capitalizes "your admin wallet" or "artwork #3", never an address. */
export const startSentence = (value: string) => (/^[a-z]+[\s#]/.test(value) ? capitalize(value) : value);

/** "your collection", "your collection and your sale contract", "a, b and c". */
export const joined = (parts: string[]) => (parts.length <= 1 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`);

/** One of his wallets or contracts by its name, anyone else by a short address. */
export const who = (ctx: WatchAlertContext, address: string) => ctx.names.get(address) ?? shortWallet(address);

/** Where he lets a contract sell or stops it, and where all sales are resumed. */
export const SELLERS = "Collections → Contracts → Minters";
export const SALE_ROW = "Collections → Contracts → Sale";

/** What must happen first before one of the site's contracts can sell, to end a sentence saying it can; else "". */
export function onceSelling(ctx: WatchAlertContext, contract: string): string {
  const voted = ctx.sellers && !ctx.sellers.has(contract) ? `${who(ctx, contract)} is voted in again` : "";
  const resumed = ctx.paused?.has(contract) ? "your admin wallet resumes all sales" : "";
  if (voted && resumed) return ` once ${voted} and ${resumed}, in Collections → Contracts`;
  if (voted) return ` once ${voted} in ${SELLERS}`;
  return resumed ? ` once ${resumed} in ${SALE_ROW}` : "";
}

const NAME_MAX = 60;

/** An artwork in an alert: its name, or its number in the collection when no name is known anywhere. */
export const artworkName = (title: string | null | undefined, tokenId: string | number) => (title ? `“${cut(title, NAME_MAX)}”` : `artwork #${tokenId}`);

export function artwork(ctx: WatchAlertContext, tokenId: unknown): string {
  const id = typeof tokenId === "string" ? tokenId : String(count(tokenId));
  return artworkName(ctx.titles.get(id), id);
}

const HIDDEN = /[\u0000-\u001f\u007f\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g;
const QUOTES = /["“”„‟«»‹›]/g;

/** A name someone else wrote (a contract's, a token's): it can't end its own quotes and go on in the site's voice, nor
 * turn the words around it. */
export const outsideName = (name: string | null | undefined) => cut((name ?? "").replace(HIDDEN, "").replace(QUOTES, "'"), NAME_MAX);

/** What is known of a contract that isn't the site's, in one sentence. */
export function contractFacts(ctx: WatchAlertContext, address: string, subject = "The contract"): string {
  const facts = ctx.contracts?.get(address);
  const called = outsideName(facts?.name);
  const name = called ? `, which calls itself “${called}”` : "";
  const maker = facts?.maker ? (ctx.names.get(facts.maker) ?? `${shortWallet(facts.maker)}, not one of your wallets`) : null;
  const since = maker && facts?.since ? ` on ${dubaiDay(facts.since)}` : "";
  const made = maker ? `${name ? " and" : ", which"} was made by ${maker}${maker.includes(",") && since ? "," : ""}${since}` : "";
  return `${subject} is ${shortWallet(address)}${name}${made}.`;
}

/** An outside contract's whole address and its page on TzKT, for the email. */
export const contractDetails = (address: string): Pick<Told, "more" | "links"> => ({
  more: [`Its full address: ${address}`],
  links: [{ lead: "The contract on TzKT:", href: explorerUrl(address) }],
});

export const tokenKey = (contract: string, tokenId: string | null) => `${contract}:${tokenId ?? "0"}`;

/** The money of a sale: the collection hands it to the payout contract, which passes it on in the same operation. */
export const IN_PAYOUT_WALLET = "The money is in your payout wallet.";
