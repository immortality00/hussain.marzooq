import { adminWrite, type AdminSlice } from "@/lib/client/admin-store";
import type { IdentityAnswer } from "@/lib/client/admin-security-api";
import { LATE_STATUSES, ReadFailure } from "@/lib/client/nft-public-api";
import { expectVersion, throwIfRecordChanged } from "@/lib/record-changed";
import type { CollectionSettings } from "@/lib/nft/collection-settings";
import type { OpenOffer } from "@/lib/nft/offers";
import type { Registration } from "@/lib/nft/registration";
import type { TokenChainState } from "@/lib/nft/token-state";
import type { ContractsState } from "@/lib/server/nft-contracts-state";
import type { HistoryRow } from "@/lib/nft/history";
import type { ArtworkOffers, OfferedArtwork } from "@/lib/server/nft-offers";
import type { RoyaltiesWaiting } from "@/lib/server/nft-royalties";
import type { WalletCopy } from "@/lib/server/nft-wallet-copies";
import type { SavedMedia } from "@/app/admin/(protected)/media/lib/media-store";

// The admin's NFT requests. Every write goes through adminWrite and names the admin data it changes.

const NFT_API = "/api/admin/nft";
const SAVE_TOUCHES: readonly AdminSlice[] = ["media", "dashboard", "mediaTags", "blog", "nft"];

type Reply = Record<string, unknown> & { ok?: boolean; error?: string };

async function call(url: string, init: RequestInit, touches: readonly AdminSlice[]): Promise<Reply> {
  const res = await adminWrite(url, { ...init, headers: { "Content-Type": "application/json", ...(init.headers ?? {}) } }, touches);
  const body = ((await res.json().catch(() => null)) ?? {}) as Reply;
  if (!res.ok && !(res.status === 409 && "state" in body)) {
    throwIfRecordChanged(body);
    throw new Error(typeof body.error === "string" ? body.error : `Request failed (${res.status}).`);
  }
  return body;
}

const post = (url: string, body: unknown, touches: readonly AdminSlice[] = []) =>
  call(url, { method: "POST", body: JSON.stringify(body ?? {}) }, touches);

export async function newMintDraft(): Promise<string> {
  const reply = await post(`${NFT_API}/drafts`, {}, ["nft"]);
  return String(reply.draftId);
}

export async function buildMintMetadata(body: Record<string, unknown>) {
  const reply = await post(`${NFT_API}/metadata`, body, ["nft"]);
  return { metadataUri: String(reply.metadataUri), registration: reply.registration as Registration };
}

/** Pins an interactive artwork's folder (its page and its cover) through the site, which keeps the page to play it. */
export async function pinArtworkFolder(input: { draftId: string; page: File; cover: File }): Promise<string> {
  const form = new FormData();
  form.append("draftId", input.draftId);
  form.append("page", input.page, input.page.name);
  form.append("cover", input.cover, input.cover.name);
  const res = await adminWrite(`${NFT_API}/folder`, { method: "POST", body: form }, []);
  const body = ((await res.json().catch(() => null)) ?? {}) as Reply;
  if (!res.ok || typeof body.id !== "string") {
    throw new Error(typeof body.error === "string" ? body.error : `The artwork could not be stored (${res.status}).`);
  }
  return body.id;
}

/** `level` / `head` while pending: the block the registration landed in and the chain's latest. */
export type DraftCheck = { state: string; tokenId?: number | null; error?: string; level?: number | null; head?: number | null };

export async function confirmMintDraft(id: string, operationHash: string | null): Promise<DraftCheck> {
  return (await post(`${NFT_API}/drafts/${id}/confirm`, { operationHash }, ["nft"])) as DraftCheck;
}

export async function finishMintDraft(id: string): Promise<SavedMedia & { created: boolean }> {
  return (await post(`${NFT_API}/drafts/${id}/finish`, {}, SAVE_TOUCHES)) as unknown as SavedMedia & { created: boolean };
}

export async function discardMintDraft(id: string, notSent: boolean) {
  await post(`${NFT_API}/drafts/${id}/discard`, { notSent }, ["nft"]);
}

/** A read of the chain through the site; one that came back late can be asked again (readPatiently). */
async function readFrom(path: string, failed: string, signal?: AbortSignal): Promise<Reply> {
  const res = await fetch(`${NFT_API}/${path}`, { cache: "no-store", signal });
  const body = ((await res.json().catch(() => null)) ?? {}) as Reply;
  if (res.ok) return body;
  throw new ReadFailure(typeof body.error === "string" ? body.error : `${failed} (${res.status}).`, LATE_STATUSES.has(res.status), body);
}

const readOffers = (path: string) => readFrom(path, "The offers could not be read");

/** The contracts and the wallets' balances (in mutez) as the chain holds them now. */
export async function readChain(): Promise<{ contracts: ContractsState; balances: Record<string, number> }> {
  const body = await readFrom("chain", "The chain could not be read");
  const balances = body.balances && typeof body.balances === "object" ? (body.balances as Record<string, number>) : {};
  return { contracts: body.contracts as ContractsState, balances };
}

/** The copies of this collection a wallet holds, each with its artwork on the site (Copies in this wallet). */
export async function readWalletCopies(wallet: string): Promise<WalletCopy[]> {
  const body = await readFrom(`wallet-copies?wallet=${encodeURIComponent(wallet)}`, "The wallet's copies could not be read");
  return Array.isArray(body.copies) ? (body.copies as WalletCopy[]) : [];
}

/** Every offer still holding tez, by artwork (Collections → Offers), read fresh from the chain. */
export async function readAllOffers(wallet: string | null): Promise<OfferedArtwork[]> {
  const body = await readOffers(`offers${wallet ? `?wallet=${encodeURIComponent(wallet)}` : ""}`);
  return Array.isArray(body.artworks) ? (body.artworks as OfferedArtwork[]) : [];
}

/** A minted artwork's history, read fresh from the chain (an offer's pop-up). */
export async function readTokenHistory(mediaId: string): Promise<HistoryRow[]> {
  const body = await readFrom(`tokens/${encodeURIComponent(mediaId)}/activity`, "The history could not be read");
  return Array.isArray(body.history) ? (body.history as HistoryRow[]) : [];
}

/** The offers still holding tez on a minted artwork and its royalty for offers, read fresh from the chain (NFT3i). */
export async function readTokenOffers(mediaId: string): Promise<ArtworkOffers> {
  const body = await readOffers(`tokens/${encodeURIComponent(mediaId)}/offers`);
  return { offers: Array.isArray(body.offers) ? (body.offers as OpenOffer[]) : [], royalty: typeof body.royalty === "number" ? body.royalty : null };
}

/** The royalties waiting in the payout contract in objkt's wrapped tez, and the wallets that may send them on. */
export async function readRoyaltiesWaiting(withinMs: number): Promise<RoyaltiesWaiting> {
  const body = await readFrom("royalties", "The royalties could not be read", AbortSignal.timeout(withinMs));
  return {
    waitingMutez: Number.isSafeInteger(body.waitingMutez) ? (body.waitingMutez as number) : 0,
    signers: Array.isArray(body.signers) ? body.signers.filter((address): address is string => typeof address === "string") : [],
  };
}

export async function readContracts(): Promise<ContractsState> {
  return (await readChain()).contracts;
}

export type TokenRefresh = SavedMedia & { chain: TokenChainState };

export type OperationState = { state: "pending" | "applied" | "failed"; errors: string[] };

/** Whether the chain has applied an operation the admin's wallet sent, as the site reads it from TzKT. */
export async function readOperation(hash: string): Promise<OperationState> {
  const reply = await post(`${NFT_API}/operation`, { hash });
  const state = reply.state === "applied" || reply.state === "failed" ? reply.state : "pending";
  return { state, errors: Array.isArray(reply.errors) ? reply.errors.filter((error): error is string => typeof error === "string") : [] };
}

/** Four minutes went by and the chain hadn't shown the operation: it may still land, so it isn't "not done". */
export class OperationNotSeen extends Error {
  constructor() {
    super("Sent, but the chain hasn't shown it after 4 minutes. It may still land: reload this page in a minute.");
    this.name = "OperationNotSeen";
  }
}

const FOLLOW_EVERY_MS = 3_000;
const FOLLOW_FOR_MS = 240_000;
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Waits until the chain has applied an operation the admin's wallet sent: the site asked every 3 s (TzKT shows it a
 * few seconds after its block), for up to 4 minutes; a look that fails (TzKT slow, a dropped request) is just another
 * look later. Throws the chain's refusal, or OperationNotSeen. Never scans blocks over the node (see SentOperation).
 */
export async function followAdminOperation(
  hash: string,
  { everyMs = FOLLOW_EVERY_MS, giveUpMs = FOLLOW_FOR_MS, wait = pause }: { everyMs?: number; giveUpMs?: number; wait?: (ms: number) => Promise<void> } = {}
): Promise<void> {
  const deadline = Date.now() + giveUpMs;
  while (Date.now() < deadline) {
    const reply = await readOperation(hash).catch(() => null);
    if (reply?.state === "applied") return;
    if (reply?.state === "failed") {
      const why = reply.errors.length ? ` (${reply.errors.join(", ")})` : "";
      throw new Error(`the chain refused it${why}. Only the network fee was spent.`);
    }
    await wait(everyMs);
  }
  throw new OperationNotSeen();
}

/** Re-reads a minted artwork's token; after an action, its operation's hash makes the read wait for TzKT to show it.
 * `offers`: those that action answered, whose alerts the site then reads. */
export async function refreshMintedToken(mediaId: string, hash?: string, offers: number[] = []): Promise<TokenRefresh> {
  const body = { ...(hash ? { hash } : {}), ...(offers.length ? { offers } : {}) };
  return (await post(`${NFT_API}/tokens/${mediaId}/refresh`, body, offers.length ? ["media", "alerts"] : ["media"])) as unknown as TokenRefresh;
}

/** Re-reads every artwork minted here (after all sales are paused or resumed); the NFT page follows. */
export async function syncAllMintedTokens(salesPaused: boolean): Promise<{ checked: number; changed: number }> {
  return (await post(`${NFT_API}/tokens/sync`, { salesPaused }, ["media"])) as unknown as { checked: number; changed: number };
}

export async function saveHistoryRecord(mediaId: string, operationHash: string) {
  return (await post(`${NFT_API}/tokens/${mediaId}/history`, { operationHash }, ["media"])) as Partial<SavedMedia> & {
    state?: string;
  };
}

/** The collection's prices, with Face ID / Touch ID (or the password) for the server to check. */
export async function saveCollectionSettings(form: Record<string, string>, expected: string | null, identity: IdentityAnswer) {
  const reply = await call(
    `${NFT_API}/collection`,
    { method: "PATCH", body: JSON.stringify({ ...form, identity }), headers: expectVersion(expected) },
    ["nft", "alerts"]
  );
  return reply.settings as CollectionSettings;
}
