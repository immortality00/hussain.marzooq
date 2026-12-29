import { textToHex } from "./ipfs-cid";
import type { Listing, Registration } from "./registration";
import { TEZOS_CONTRACTS } from "./tezos-contracts";

// Every contract call the site makes, as plain data: which contract, which entrypoint, which arguments
// (in Taquito's object form: bytes as hex, mutez and nat as strings, options as value or null), and the
// tez it carries, in mutez. The wallet code turns a list of them into one approval.

export type ContractCall = { contract: string; entrypoint: string; args: unknown; amountMutez?: number };

const { collection, sale, payout, offers } = TEZOS_CONTRACTS;
const all = [collection, sale, payout, offers];

export const registerCall = (metadataUri: string, r: Registration): ContractCall => ({
  contract: collection,
  entrypoint: "register",
  args: {
    metadata_uri: textToHex(metadataUri),
    cap: r.cap === null ? null : String(r.cap),
    mint_end: r.mintEnd,
    floor: String(r.floorMutez),
    commercial_floor: r.commercialFloorMutez === null ? null : String(r.commercialFloorMutez),
  },
});

export const setSaleCall = (tokenId: number, listing: Listing): ContractCall => ({
  contract: sale,
  entrypoint: "set_sale",
  args: {
    token_id: String(tokenId),
    price: String(listing.priceMutez),
    start: listing.start,
    end: listing.end,
    max_per_wallet: String(listing.maxPerWallet),
  },
});

export const pauseSaleCall = (tokenId: number, paused: boolean): ContractCall => ({
  contract: sale,
  entrypoint: "set_sale_paused",
  args: { token_id: String(tokenId), paused },
});

export const removeSaleCall = (tokenId: number): ContractCall => ({ contract: sale, entrypoint: "remove_sale", args: String(tokenId) });

export const commercialPriceCall = (tokenId: number, priceMutez: number): ContractCall => ({
  contract: sale,
  entrypoint: "set_commercial_price",
  args: { token_id: String(tokenId), price: String(priceMutez) },
});

export const removeCommercialPriceCall = (tokenId: number): ContractCall => ({
  contract: sale,
  entrypoint: "remove_commercial_price",
  args: String(tokenId),
});

export const historyCall = (tokenId: number, text: string, uri: string | null): ContractCall => ({
  contract: collection,
  entrypoint: "add_history",
  args: { token_id: String(tokenId), text: textToHex(text), uri: uri ? textToHex(uri) : null },
});

/** A mistaken registration, while nothing has sold: its held copies are destroyed and it can never be sold. */
export const retireCall = (tokenId: number): ContractCall => ({ contract: collection, entrypoint: "retire", args: String(tokenId) });

/** Ends the edition at what has sold: the copies the collection still holds are destroyed, nothing more can be bought. */
export const closeCall = (tokenId: number): ContractCall => ({ contract: collection, entrypoint: "close", args: String(tokenId) });

/**
 * What closing or retiring an edition would leave on the sale contract (its listing, its commercial rights price):
 * removed in the same approval, as nothing can be bought or priced on it any more.
 */
export function saleLeftoverCalls(tokenId: number, chain: { sale: unknown; commercialPriceMutez: number | null }): ContractCall[] {
  return [
    ...(chain.sale ? [removeSaleCall(tokenId)] : []),
    ...(chain.commercialPriceMutez !== null ? [removeCommercialPriceCall(tokenId)] : []),
  ];
}

/** Pausing or resuming every sale: the sale contract's listings and the offers contract's offers, in one approval. */
export const pauseAllCalls = (paused: boolean): ContractCall[] => [
  { contract: sale, entrypoint: "set_paused", args: paused },
  { contract: offers, entrypoint: "set_paused", args: paused },
];

export type BuyInput = { tokenId: number; quantity: number; recipient: string; commercial: boolean; amountMutez: number };

/**
 * A purchase: `quantity` copies for `recipient`, with the commercial rights when `commercial` (one copy only). It is
 * the collection's `buy`, naming the sale contract: the collection hands over the copies and the sale records it.
 */
export const buyCall = ({ tokenId, quantity, recipient, commercial, amountMutez }: BuyInput): ContractCall => ({
  contract: collection,
  entrypoint: "buy",
  args: { seller: sale, token_id: String(tokenId), quantity: String(quantity), recipient, commercial },
  amountMutez,
});

/** The commercial rights of a 1/1, bought by the wallet holding it (the collection refuses anyone else). */
export const buyRightsCall = (tokenId: number, amountMutez: number): ContractCall => ({
  contract: sale,
  entrypoint: "buy_commercial_rights",
  args: String(tokenId),
  amountMutez,
});

/** Copies of one artwork that a send or a burn moves. */
export type CopyMove = { tokenId: number; amount: number };

/** Sends copies the wallet `from` holds to `to`, all in one call (FA2 `transfer`; only the holder can sign it). */
export const transferCall = (from: string, to: string, copies: CopyMove[]): ContractCall => ({
  contract: collection,
  entrypoint: "transfer",
  args: [{ from_: from, txs: copies.map((copy) => ({ to_: to, token_id: String(copy.tokenId), amount: String(copy.amount) })) }],
});

/** Destroys copies the wallet `from` holds (the collection lets only the holder burn; the edition never reopens). */
export const burnCall = (from: string, copies: CopyMove[]): ContractCall => ({
  contract: collection,
  entrypoint: "burn",
  args: copies.map((copy) => ({ from_: from, token_id: String(copy.tokenId), amount: String(copy.amount) })),
});

/**
 * A collector's listing on objkt's marketplace, bought: `copies` of ask `askId`, paying exactly `amountMutez` (the
 * listed price per copy times the copies). The payout contract is named as the referrer, so a referral bonus the
 * seller offered reaches it like a royalty (Hussain, NFT3h).
 */
export const fulfillAskCall = (askId: number, copies: number, amountMutez: number): ContractCall => ({
  contract: TEZOS_CONTRACTS.objktMarketplace,
  entrypoint: "fulfill_ask",
  args: { ask_id: String(askId), amount: String(copies), proxy_for: null, condition_extra: null, referrers: { [payout]: "10000" } },
  amountMutez,
});

/** An offer of `amountMutez` for one copy of the artwork, held by the offers contract until `expiry` (NFT3i). */
export const offerCall = (tokenId: number, expiry: string, amountMutez: number): ContractCall => ({
  contract: offers,
  entrypoint: "offer",
  args: { token_id: String(tokenId), expiry },
  amountMutez,
});

/** Its maker takes an offer back: its tez goes home. */
export const withdrawOfferCall = (offerId: number): ContractCall => ({ contract: offers, entrypoint: "withdraw", args: String(offerId) });

/** Expired offers returned to their makers (anyone can send it). */
export const returnExpiredCall = (offerIds: number[]): ContractCall => ({
  contract: offers,
  entrypoint: "return_expired",
  args: offerIds.map(String),
});

/** Offers declined by the admin: each one's tez goes back to its maker. */
export const declineOffersCall = (offerIds: number[]): ContractCall => ({
  contract: offers,
  entrypoint: "decline",
  args: offerIds.map(String),
});

/** The admin accepts an offer for a copy the collection holds: the collection hands it over and pays the payout contract. */
export const acceptHeldCall = (offerId: number): ContractCall => ({ contract: offers, entrypoint: "accept_held", args: String(offerId) });

/**
 * A holder accepts an offer for their own copy, in one approval: the offers contract becomes their operator for that
 * token only, takes the copy to the offer's maker and pays them (the royalty to the payout contract), and stops being
 * their operator — nothing stays approved.
 */
export function acceptOfferCalls(holder: string, tokenId: number, offerId: number): ContractCall[] {
  const operator = { owner: holder, operator: offers, token_id: String(tokenId) };
  return [
    { contract: collection, entrypoint: "update_operators", args: [{ add_operator: operator }] },
    { contract: offers, entrypoint: "accept", args: String(offerId) },
    { contract: collection, entrypoint: "update_operators", args: [{ remove_operator: operator }] },
  ];
}

/**
 * A holder accepts an offer made on objkt (NFT3k), in one approval: objkt's marketplace becomes their operator for that
 * token only, takes the copy to the offer's maker and pays them (with its fee and the artist's royalty), and stops being
 * their operator (objkt's own site leaves it one).
 */
export function acceptMarketOfferCalls(holder: string, tokenId: number, offerId: number): ContractCall[] {
  const operator = { owner: holder, operator: TEZOS_CONTRACTS.objktMarketplace, token_id: String(tokenId) };
  return [
    { contract: collection, entrypoint: "update_operators", args: [{ add_operator: operator }] },
    {
      contract: TEZOS_CONTRACTS.objktMarketplace,
      entrypoint: "fulfill_offer",
      args: { offer_id: String(offerId), token_id: String(tokenId), condition_extra: null },
    },
    { contract: collection, entrypoint: "update_operators", args: [{ remove_operator: operator }] },
  ];
}

/** The artwork's royalty for offers a holder accepts, recorded once (basis points, at most 2,500). */
export const setRoyaltyCall = (tokenId: number, royaltyBps: number): ContractCall => ({
  contract: offers,
  entrypoint: "set_royalty",
  args: { token_id: String(tokenId), royalty: String(royaltyBps) },
});

export type WalletRole = "admin" | "guardian";
export type VoteAction = "propose" | "cancel" | "accept";

/** A change of admin or guardian is voted on all four contracts at once: one approval per wallet. */
export function controlVoteCalls(role: WalletRole, action: VoteAction, candidate: string | null): ContractCall[] {
  const entrypoint = `${action}_${role}`;
  return all.map((contract) => ({ contract, entrypoint, args: action === "propose" ? candidate : null }));
}

/** The payout wallet lives on the payout contract only; its new wallet accepts with its own public key. */
export function payoutVoteCall(action: VoteAction, value: string | null): ContractCall {
  return { contract: payout, entrypoint: `${action}_payout`, args: action === "cancel" ? null : value };
}

/** Royalties paid in objkt's wrapped tez, sent on from the payout contract: only ever to the payout wallet. */
export const forwardWrappedCall = (amountMutez: number): ContractCall => ({
  contract: payout,
  entrypoint: "forward_fa12",
  args: { token: TEZOS_CONTRACTS.wrappedTez, amount: String(amountMutez) },
});

export type MinterAction = "propose" | "cancel" | "confirm" | "remove";

export const minterCall = (action: MinterAction, minter: string): ContractCall => ({
  contract: collection,
  entrypoint: `${action}_minter`,
  args: minter,
});
