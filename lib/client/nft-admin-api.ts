import { adminWrite, type AdminSlice } from "@/lib/client/admin-store";
import type { IdentityAnswer } from "@/lib/client/admin-security-api";
import { expectVersion, throwIfRecordChanged } from "@/lib/record-changed";
import type { CollectionSettings } from "@/lib/nft/collection-settings";
import type { Registration } from "@/lib/nft/registration";
import type { TokenChainState } from "@/lib/nft/token-state";
import type { ContractsState } from "@/lib/server/nft-contracts-state";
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

/** The three contracts as the chain holds them now, and the tez (in mutez) each wallet of the collection holds. */
/** The contracts and the wallets' balances as the chain holds them now. */
export async function readChain(): Promise<{ contracts: ContractsState; balances: Record<string, number> }> {
  const res = await fetch(`${NFT_API}/chain`, { cache: "no-store" });
  const body = ((await res.json().catch(() => null)) ?? {}) as Reply;
  if (!res.ok) throw new Error(typeof body.error === "string" ? body.error : `The chain could not be read (${res.status}).`);
  const balances = body.balances && typeof body.balances === "object" ? (body.balances as Record<string, number>) : {};
  return { contracts: body.contracts as ContractsState, balances };
}

/** The copies of this collection a wallet holds, each with its artwork on the site (Copies in this wallet). */
export async function readWalletCopies(wallet: string): Promise<WalletCopy[]> {
  const res = await fetch(`${NFT_API}/wallet-copies?wallet=${encodeURIComponent(wallet)}`, { cache: "no-store" });
  const body = ((await res.json().catch(() => null)) ?? {}) as Reply;
  if (!res.ok) throw new Error(typeof body.error === "string" ? body.error : `The wallet's copies could not be read (${res.status}).`);
  return Array.isArray(body.copies) ? (body.copies as WalletCopy[]) : [];
}

export async function readContracts(): Promise<ContractsState> {
  return (await readChain()).contracts;
}

export type TokenRefresh = SavedMedia & { chain: TokenChainState };

/** Re-reads a minted artwork's token; after an action, its operation's hash makes the read wait for TzKT to show it. */
export async function refreshMintedToken(mediaId: string, hash?: string): Promise<TokenRefresh> {
  return (await post(`${NFT_API}/tokens/${mediaId}/refresh`, hash ? { hash } : {}, ["media"])) as unknown as TokenRefresh;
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
