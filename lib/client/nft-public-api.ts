import type { HistoryRow, ResaleListing } from "@/lib/nft/history";
import type { RecipientCheck } from "@/lib/nft/send-address";
import type { PublicNftItem } from "@/lib/server/public-nfts";

// The NFT page's calls to the site: an artwork as the chain holds it now, and the confirmation of a purchase, a
// send or a burn of its copies.

export type ListingReply =
  /** `bought`: the copies the wallet asked about has bought of it (its limit per wallet counts them). */
  | { state: "read" | "confirmed"; item: PublicNftItem; bought?: number }
  /** Not on the chain yet; `head` is the latest block, for the progress view. */
  | { state: "pending"; head?: number | null }
  | { state: "failed" | "unrelated" };

const TIMEOUT_MS = 20_000;

/**
 * The artwork fresh from the chain; with `hash`, whether that purchase, send or burn of it is on the chain yet;
 * with `wallet`, how many copies that wallet has bought of it.
 */
export async function readListing(id: string, { hash, wallet }: { hash?: string; wallet?: string } = {}): Promise<ListingReply> {
  let response: Response;
  try {
    response = await fetch(`/api/nft/${encodeURIComponent(id)}/listing`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...(hash ? { hash } : {}), ...(wallet ? { wallet } : {}) }),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new Error(navigator.onLine === false ? "No connection." : "The site didn't answer. Try again.");
  }
  const body = (await response.json().catch(() => null)) as { ok?: boolean; error?: unknown } & Partial<ListingReply> | null;
  if (!response.ok || !body?.ok) {
    throw new Error(typeof body?.error === "string" ? body.error : "The site couldn't read the artwork. Try again.");
  }
  return body as ListingReply;
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export type OperationFollow = { state: "confirmed"; item: PublicNftItem } | { state: "failed" } | { state: "unrelated" } | { state: "timeout" };

/**
 * Asks until TzKT shows the operation (a purchase, a send or a burn) applied (or refused), every 3 s for up to 3
 * minutes; each look in between reports the latest block (`onPending`). A failed look (TzKT slow, a dropped
 * request) is just another look later.
 */
export async function followOperation(
  id: string,
  hash: string,
  { everyMs = 3_000, giveUpMs = 180_000, onPending }: { everyMs?: number; giveUpMs?: number; onPending?: (head: number | null) => void } = {}
): Promise<OperationFollow> {
  const deadline = Date.now() + giveUpMs;
  while (Date.now() < deadline) {
    const reply = await readListing(id, { hash }).catch(() => null);
    if (reply?.state === "confirmed") return { state: "confirmed", item: reply.item };
    if (reply?.state === "failed" || reply?.state === "unrelated") return { state: reply.state };
    if (reply?.state === "pending") onPending?.(reply.head ?? null);
    await pause(everyMs);
  }
  return { state: "timeout" };
}

export type CartReply =
  /** `missing`: the ids no longer sold here (hidden, retired). `bought`: what the wallet asked about has bought of
   * each, by token id. */
  | { state: "read" | "confirmed"; items: PublicNftItem[]; missing: string[]; bought?: Record<string, number> }
  | { state: "pending"; head?: number | null }
  | { state: "failed" | "unrelated" };

/**
 * The cart's artworks fresh from the chain; with `hash`, whether that purchase of all of them is on the chain yet;
 * with `wallet`, how many copies that wallet has bought of each.
 */
export function readCart(ids: string[], { hash, wallet }: { hash?: string; wallet?: string } = {}): Promise<CartReply> {
  const body = { ids, ...(hash ? { hash } : {}), ...(wallet ? { wallet } : {}) };
  return post<CartReply>("/api/nft/cart", body, "The site couldn't read the cart's artworks. Try again.");
}

export type CartFollow =
  | { state: "confirmed"; items: PublicNftItem[] }
  | { state: "failed" }
  | { state: "unrelated" }
  | { state: "timeout" };

/** The cart's purchase, followed as followOperation follows one artwork's: every 3 s for up to 3 minutes. */
export async function followCart(
  ids: string[],
  hash: string,
  { everyMs = 3_000, giveUpMs = 180_000, onPending }: { everyMs?: number; giveUpMs?: number; onPending?: (head: number | null) => void } = {}
): Promise<CartFollow> {
  const deadline = Date.now() + giveUpMs;
  while (Date.now() < deadline) {
    const reply = await readCart(ids, { hash }).catch(() => null);
    if (reply?.state === "confirmed") return { state: "confirmed", items: reply.items };
    if (reply?.state === "failed" || reply?.state === "unrelated") return { state: reply.state };
    if (reply?.state === "pending") onPending?.(reply.head ?? null);
    await pause(everyMs);
  }
  return { state: "timeout" };
}

async function post<T>(path: string, body: Record<string, unknown>, fallback: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new Error(navigator.onLine === false ? "No connection." : "The site didn't answer. Try again.");
  }
  const reply = (await response.json().catch(() => null)) as ({ ok?: boolean; error?: unknown } & T) | null;
  if (!response.ok || !reply?.ok) throw new Error(typeof reply?.error === "string" ? reply.error : fallback);
  return reply;
}

export type ArtworkActivityReply = { history: HistoryRow[]; resale: ResaleListing[] };

/** An artwork's history and its collectors' resale listings (NftHistory, FromCollectors). */
export function readActivity(id: string): Promise<ArtworkActivityReply> {
  return post<ArtworkActivityReply>(`/api/nft/${encodeURIComponent(id)}/activity`, {}, "The history couldn't be read. Try again.");
}

/** What the chain says about `recipient` for the wallet sending to it (a lookalike, a contract, never used). */
export async function checkRecipient(wallet: string, recipient: string): Promise<RecipientCheck> {
  const reply = await post<{ check: RecipientCheck }>("/api/nft/send-check", { wallet, recipient }, "The address couldn't be checked. Try again.");
  return reply.check;
}

export type Holdings = { owned: Record<string, number>; bought: Record<string, number> };

/** How many copies of each artwork minted here a wallet holds, and how many it has bought, by token id. */
export async function readHoldings(wallet: string): Promise<Holdings> {
  const reply = await post<Partial<Holdings>>("/api/nft/holdings", { wallet }, "The wallet's artworks couldn't be read.");
  return { owned: reply.owned ?? {}, bought: reply.bought ?? {} };
}
