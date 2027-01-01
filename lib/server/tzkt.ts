import type { OfferEvent } from "@/lib/nft/history";
import { offerTokenOf, parseOffer, type OpenOffer } from "@/lib/nft/offers";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import type { ContractFacts, TokenFacts } from "@/lib/nft/watch-alerts";
import { firstAnswer, noAnswerReason } from "@/lib/server/first-answer";

// Every read of the chain, through TzKT's public API (free, no key). Server only: the browser never
// asks TzKT. Errors say "TzKT" so routes can answer 502 with the reason.

const TIMEOUT_MS = 10_000;

// TzKT's free limit is ten requests a second, and one opened artwork asks about that many at once: past it the answer is
// 429, and a second later all is well again. So a refused read waits and asks again, inside the same limit, instead of
// failing (2027-01-01: "The chain index isn't answering" in the admin while TzKT was fine).
const BUSY_WAIT_MS = 1_100;
const BUSY_TRIES = 3;

/** A TzKT answer, with the chain level TzKT says it had indexed when it answered (its `tzkt-level` header). */
export async function tzktRequest(path: string): Promise<{ body: unknown; level: number | null }> {
  const giveUpAt = Date.now() + TIMEOUT_MS;
  let response: Response;
  for (let tries = 1; ; tries += 1) {
    try {
      response = await firstAnswer(
        (signal) =>
          fetch(`${TEZOS_CONTRACTS.tzktApi}${path}`, { headers: { Accept: "application/json" }, cache: "no-store", signal }),
        Math.max(1_000, giveUpAt - Date.now()),
      );
    } catch (error) {
      throw new Error(`TzKT did not answer: ${noAnswerReason(error)}`);
    }
    if (response.status !== 429 || tries === BUSY_TRIES) break;
    // Spread out, so reads refused together don't all come back together.
    await new Promise((resolve) => setTimeout(resolve, BUSY_WAIT_MS + Math.random() * 500));
  }
  const header = Number(response.headers.get("tzkt-level"));
  const level = Number.isSafeInteger(header) && header > 0 ? header : null;
  if (response.status === 204 || response.status === 404) return { body: null, level };
  if (!response.ok) throw new Error(`TzKT answered ${response.status}.`);
  const body = await response.json().catch(() => {
    throw new Error("TzKT returned something the site cannot read.");
  });
  return { body, level };
}

async function get(path: string): Promise<unknown> {
  return (await tzktRequest(path)).body;
}

const enc = encodeURIComponent;

export async function tzktStorage(contract: string): Promise<Record<string, unknown> | null> {
  const body = await get(`/v1/contracts/${enc(contract)}/storage`);
  return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
}

/** One big map value, or null when the key is absent or was removed. */
export async function tzktBigMapValue(contract: string, map: string, key: string): Promise<unknown> {
  const body = await get(`/v1/contracts/${enc(contract)}/bigmaps/${enc(map)}/keys/${enc(key)}`);
  const entry = body && typeof body === "object" ? (body as { active?: unknown; value?: unknown }) : null;
  return entry && entry.active === true ? entry.value : null;
}

/** Every active key of a (small) big map: the minters, their votes. */
export async function tzktBigMapEntries(contract: string, map: string): Promise<{ key: unknown; value: unknown }[]> {
  const body = await get(`/v1/contracts/${enc(contract)}/bigmaps/${enc(map)}/keys?active=true&limit=100`);
  return Array.isArray(body)
    ? body.map((entry: { key?: unknown; value?: unknown }) => ({ key: entry.key, value: entry.value }))
    : [];
}

/**
 * Several keys of a big map in one request each 100 keys: the active ones, by key. TzKT refuses a `key.in` list of
 * one ("must contain at least two items", 400), so a lone key — one minted artwork, or the last of a batch — is
 * asked for with `key=`. `strict`: an answer that isn't a list throws, where a missing key means something has ended.
 */
export async function tzktBigMapValues(
  contract: string,
  map: string,
  keys: string[],
  { strict = false }: { strict?: boolean } = {}
): Promise<Map<string, unknown>> {
  const out = new Map<string, unknown>();
  for (let start = 0; start < keys.length; start += 100) {
    const batch = keys.slice(start, start + 100).map(enc);
    const filter = batch.length === 1 ? `key=${batch[0]}` : `key.in=${batch.join(",")}`;
    const body = await get(`/v1/contracts/${enc(contract)}/bigmaps/${enc(map)}/keys?active=true&limit=10000&select=key,value&${filter}`);
    if (!Array.isArray(body)) {
      if (strict) throw new Error(`TzKT doesn't know the ${map} of ${contract}.`);
      continue;
    }
    for (const entry of body as { key?: unknown; value?: unknown }[]) {
      if (typeof entry.key === "string") out.set(entry.key, entry.value);
    }
  }
  return out;
}

/**
 * The copies a wallet has bought of each artwork on the sale contract, by token id: its `bought` big map, keyed by
 * token id and buyer (the wallet that called `buy`). One request: a wallet has at most one key per artwork.
 */
export async function tzktWalletBought(wallet: string): Promise<Map<string, number>> {
  const sale = enc(TEZOS_CONTRACTS.sale);
  const body = await get(`/v1/contracts/${sale}/bigmaps/bought/keys?active=true&limit=10000&select=key,value&key.buyer=${enc(wallet)}`);
  const out = new Map<string, number>();
  if (!Array.isArray(body)) return out;
  for (const entry of body as { key?: { token_id?: unknown; buyer?: unknown }; value?: unknown }[]) {
    const tokenId = entry.key?.token_id;
    const count = Number(entry.value);
    if (entry.key?.buyer !== wallet || typeof tokenId !== "string" || !/^\d{1,18}$/.test(tokenId)) continue;
    if (Number.isSafeInteger(count) && count > 0) out.set(tokenId, count);
  }
  return out;
}

/** How many wallets hold a token (the collection, while it holds copies, among them), and how many of its copies have
 * been burned (a close or a retirement destroying held copies, among them). */
export type TokenCounts = { holders: number; burned: number };

/**
 * Each token's holders and burned copies (TzKT's counts), by token id, in one request each 100 tokens. A token TzKT
 * doesn't list has no holder and nothing burned.
 */
export async function tzktTokenCounts(contract: string, tokenIds: string[]): Promise<Map<string, TokenCounts>> {
  const out = new Map<string, TokenCounts>();
  for (let start = 0; start < tokenIds.length; start += 100) {
    const batch = tokenIds.slice(start, start + 100).map(enc).join(",");
    const body = await get(`/v1/tokens?contract=${enc(contract)}&tokenId.in=${batch}&select=tokenId,holdersCount,totalBurned&limit=10000`);
    if (!Array.isArray(body)) continue;
    for (const entry of body as { tokenId?: unknown; holdersCount?: unknown; totalBurned?: unknown }[]) {
      if (typeof entry.tokenId !== "string" || typeof entry.holdersCount !== "number") continue;
      const burned = Number(entry.totalBurned);
      out.set(entry.tokenId, { holders: entry.holdersCount, burned: Number.isSafeInteger(burned) && burned > 0 ? burned : 0 });
    }
  }
  for (const id of tokenIds) if (!out.has(id)) out.set(id, { holders: 0, burned: 0 });
  return out;
}

/** Whether TzKT has indexed an operation yet: it does so a few seconds after the node has the block. */
export async function tzktOperationIndexed(hash: string): Promise<boolean> {
  const body = await get(`/v1/operations/${enc(hash)}`);
  return Array.isArray(body) && body.length > 0;
}

export type OperationStatus = { state: "pending" | "applied" | "failed"; errors: string[] };

/**
 * An operation group as TzKT has indexed it: pending until TzKT has its block (a few seconds after the node), applied
 * once every operation in it is, failed otherwise (failed, backtracked or skipped), with the chain's error types.
 */
export async function tzktOperationStatus(hash: string): Promise<OperationStatus> {
  const body = await get(`/v1/operations/${enc(hash)}`);
  const list = Array.isArray(body) ? (body as Record<string, unknown>[]) : [];
  const statuses = list.map((entry) => entry.status);
  if (!list.length || statuses.some((status) => typeof status !== "string")) return { state: "pending", errors: [] };
  if (statuses.every((status) => status === "applied")) return { state: "applied", errors: [] };
  const errors = list.flatMap((entry) =>
    Array.isArray(entry.errors) ? entry.errors.map((error: { type?: unknown }) => String(error?.type ?? "")).filter(Boolean) : []
  );
  return { state: "failed", errors: [...new Set(errors)] };
}

export async function tzktHeadLevel(): Promise<number> {
  const body = (await get("/v1/head")) as { level?: unknown } | null;
  if (typeof body?.level !== "number") throw new Error("TzKT did not report the chain's head.");
  return body.level;
}

export type TzktTransaction = {
  hash: string;
  level: number;
  status: string;
  sender: string;
  target: string;
  entrypoint: string;
  value: unknown;
  errors: string[];
};

function transactionOf(entry: Record<string, unknown>): TzktTransaction | null {
  const parameter = entry.parameter && typeof entry.parameter === "object" ? (entry.parameter as Record<string, unknown>) : {};
  const address = (field: unknown) =>
    field && typeof field === "object" ? String((field as { address?: unknown }).address ?? "") : "";
  if (typeof entry.hash !== "string" || typeof entry.level !== "number" || typeof entry.status !== "string") return null;
  const errors = Array.isArray(entry.errors)
    ? entry.errors.map((error: { type?: unknown }) => String(error?.type ?? "")).filter(Boolean)
    : [];
  return {
    hash: entry.hash,
    level: entry.level,
    status: entry.status,
    sender: address(entry.sender),
    target: address(entry.target),
    entrypoint: typeof parameter.entrypoint === "string" ? parameter.entrypoint : "",
    value: parameter.value,
    errors,
  };
}

/**
 * Every transaction of one operation group, as TzKT has indexed it: the wallet's calls and the contracts'
 * calls behind them. Empty until TzKT has the block (or for a hash it doesn't know).
 */
export async function tzktGroupTransactions(hash: string): Promise<TzktTransaction[]> {
  const body = await get(`/v1/operations/transactions/${enc(hash)}`);
  const list = Array.isArray(body) ? (body as Record<string, unknown>[]) : [];
  return list.map(transactionOf).filter((entry): entry is TzktTransaction => entry !== null);
}

/** Calls to one entrypoint of a contract, filtered by a parameter field (e.g. the metadata link's hex). */
export async function tzktCalls(input: {
  target: string;
  entrypoint: string;
  field?: { path: string; value: string };
  hash?: string;
}): Promise<TzktTransaction[]> {
  const query = new URLSearchParams({ target: input.target, entrypoint: input.entrypoint, limit: "20" });
  if (input.field) query.set(`parameter.${input.field.path}`, input.field.value);
  const path = input.hash ? `/v1/operations/transactions/${enc(input.hash)}` : `/v1/operations/transactions?${query}`;
  const body = await get(path);
  const list = Array.isArray(body) ? (body as Record<string, unknown>[]) : [];
  return list
    .map(transactionOf)
    .filter((entry): entry is TzktTransaction => entry !== null)
    .filter((entry) => entry.target === input.target && entry.entrypoint === input.entrypoint);
}

/** A wallet's copies of this collection's artworks, by token id (only those it holds now). */
export async function tzktWalletTokens(account: string, contract: string): Promise<Map<string, number>> {
  const body = await get(
    `/v1/tokens/balances?account=${enc(account)}&token.contract=${enc(contract)}&balance.gt=0&select=token.tokenId,balance&limit=1000`
  );
  const owned = new Map<string, number>();
  for (const entry of Array.isArray(body) ? (body as Record<string, unknown>[]) : []) {
    const id = entry["token.tokenId"];
    const count = Number(entry.balance);
    if (typeof id === "string" && Number.isSafeInteger(count) && count > 0) owned.set(id, count);
  }
  return owned;
}

/** What an account holds of a contract's single token (objkt's wrapped tez), in its smallest unit. */
export async function tzktTokenBalance(account: string, contract: string): Promise<number> {
  const body = await get(`/v1/tokens/balances?account=${enc(account)}&token.contract=${enc(contract)}&select=balance&limit=1`);
  const balance = Number(Array.isArray(body) ? (body[0] ?? 0) : 0);
  return Number.isSafeInteger(balance) && balance > 0 ? balance : 0;
}

/** What a contract's tokens are called, by token id: from the metadata TzKT read (minutes after a mint at most). */
export async function tzktTokenFacts(contract: string, tokenIds: string[]): Promise<Map<string, TokenFacts>> {
  const out = new Map<string, TokenFacts>();
  if (!tokenIds.length) return out;
  const body = await get(`/v1/tokens?contract=${enc(contract)}&tokenId.in=${tokenIds.map(enc).join(",")}&select=tokenId,metadata&limit=1000`);
  for (const entry of Array.isArray(body) ? (body as Record<string, unknown>[]) : []) {
    if (typeof entry.tokenId !== "string" || !entry.metadata || typeof entry.metadata !== "object") continue;
    const { name, symbol, decimals } = entry.metadata as Record<string, unknown>;
    const places = Number(decimals ?? 0);
    out.set(entry.tokenId, {
      name: typeof name === "string" && name ? name : null,
      symbol: typeof symbol === "string" && symbol ? symbol : null,
      decimals: Number.isInteger(places) && places >= 0 && places <= 36 ? places : 0,
    });
  }
  return out;
}

export type TokenWords = { name: string; description: string; tags: string[] };

/** What a token says of itself, as marketplaces show it. Null until TzKT has read its file. */
export async function tzktTokenWords(contract: string, tokenId: number): Promise<TokenWords | null> {
  const body = await get(`/v1/tokens?contract=${enc(contract)}&tokenId=${tokenId}&select=metadata&limit=1`);
  const said = Array.isArray(body) ? (body[0] as Record<string, unknown> | null | undefined) : null;
  if (!said || typeof said !== "object" || typeof said.name !== "string") return null;
  return {
    name: said.name,
    description: typeof said.description === "string" ? said.description : "",
    tags: Array.isArray(said.tags) ? said.tags.filter((tag): tag is string => typeof tag === "string") : [],
  };
}

/** What is known of any contract: TzKT's own label for it, else the name in its metadata; who made it, and when. */
export async function tzktContractFacts(address: string): Promise<ContractFacts | null> {
  const body = await get(`/v1/accounts/${enc(address)}`);
  if (!body || typeof body !== "object") return null;
  const { alias, metadata, creator, firstActivityTime } = body as Record<string, unknown>;
  const named = metadata && typeof metadata === "object" ? (metadata as { name?: unknown }).name : null;
  const maker = creator && typeof creator === "object" ? (creator as { address?: unknown }).address : null;
  return {
    name: typeof alias === "string" && alias ? alias : typeof named === "string" && named ? named : null,
    maker: typeof maker === "string" ? maker : null,
    since: typeof firstActivityTime === "string" ? firstActivityTime : null,
  };
}

/**
 * Every address a wallet has sent tez or tokens to, newest first (its last 1,000 of each): the addresses a lookalike
 * would imitate.
 */
export async function tzktRecipientsOf(wallet: string): Promise<Set<string>> {
  const [calls, transfers] = await Promise.all([
    get(`/v1/operations/transactions?sender=${enc(wallet)}&status=applied&select=target&sort.desc=id&limit=1000`),
    get(`/v1/tokens/transfers?from=${enc(wallet)}&select=to&sort.desc=id&limit=1000`),
  ]);
  const out = new Set<string>();
  for (const entry of [...(Array.isArray(calls) ? calls : []), ...(Array.isArray(transfers) ? transfers : [])]) {
    const address = entry && typeof entry === "object" ? (entry as { address?: unknown }).address : null;
    if (typeof address === "string" && address) out.add(address);
  }
  return out;
}

/** Whether Tezos has ever seen this address (TzKT calls an address it has never seen "empty"). */
export async function tzktAccountUsed(address: string): Promise<boolean> {
  const body = (await get(`/v1/accounts/${enc(address)}?metadata=false`)) as { type?: unknown } | null;
  return Boolean(body && typeof body.type === "string" && body.type !== "empty");
}

/** An applied call, as the history reads it. */
export type TzktCall = {
  id: number;
  hash: string;
  level: number;
  timestamp: string;
  sender: string;
  /** Tez sent with it, in mutez. */
  amount: number;
  entrypoint: string;
  value: unknown;
};

function callOf(entry: Record<string, unknown>): TzktCall | null {
  const parameter = entry.parameter && typeof entry.parameter === "object" ? (entry.parameter as Record<string, unknown>) : {};
  const sender = entry.sender && typeof entry.sender === "object" ? (entry.sender as { address?: unknown }).address : null;
  if (typeof entry.id !== "number" || typeof entry.hash !== "string" || typeof entry.timestamp !== "string") return null;
  if (typeof sender !== "string" || typeof parameter.entrypoint !== "string") return null;
  return {
    id: entry.id,
    hash: entry.hash,
    level: typeof entry.level === "number" ? entry.level : 0,
    timestamp: entry.timestamp,
    sender,
    amount: typeof entry.amount === "number" ? entry.amount : 0,
    entrypoint: parameter.entrypoint,
    value: parameter.value,
  };
}

/** Applied calls matching `query` (TzKT's filters: target, entrypoint, parameter paths), newest first. */
export async function tzktAppliedCalls(query: Record<string, string>): Promise<TzktCall[]> {
  const params = new URLSearchParams({
    status: "applied",
    "sort.desc": "id",
    limit: "200",
    select: "id,hash,level,timestamp,sender,amount,parameter",
    ...query,
  });
  const body = await get(`/v1/operations/transactions?${params}`);
  return (Array.isArray(body) ? (body as Record<string, unknown>[]) : []).map(callOf).filter((call): call is TzktCall => call !== null);
}

/** A token's movements between wallets (a mint has no `from`, a burn no `to`), newest first, with each one's operation. */
export type TzktTransfer = { timestamp: string; from: string | null; to: string | null; amount: number; hash: string | null };

export async function tzktTokenTransfers(contract: string, tokenId: number): Promise<TzktTransfer[]> {
  const body = await get(
    `/v1/tokens/transfers?token.contract=${enc(contract)}&token.tokenId=${tokenId}&sort.desc=id&limit=200&select=timestamp,from,to,amount,transactionId`
  );
  const address = (field: unknown) =>
    field && typeof field === "object" && typeof (field as { address?: unknown }).address === "string"
      ? (field as { address: string }).address
      : null;
  const rows = (Array.isArray(body) ? (body as Record<string, unknown>[]) : []).filter((row) => typeof row.timestamp === "string");
  const ids = [...new Set(rows.map((row) => row.transactionId).filter((id): id is number => typeof id === "number"))];
  const hashes = new Map<number, string>();
  if (ids.length) {
    const found = await get(`/v1/operations/transactions?id.in=${ids.join(",")}&select=id,hash&limit=${ids.length}`);
    for (const entry of Array.isArray(found) ? (found as Record<string, unknown>[]) : []) {
      if (typeof entry.id === "number" && typeof entry.hash === "string") hashes.set(entry.id, entry.hash);
    }
  }
  return rows.map((row) => ({
    timestamp: row.timestamp as string,
    from: address(row.from),
    to: address(row.to),
    amount: Number(row.amount) || 0,
    hash: typeof row.transactionId === "number" ? (hashes.get(row.transactionId) ?? null) : null,
  }));
}

/** An event a contract emitted (Michelson EMIT), as TzKT indexes it. */
export type TzktEvent = {
  id: number;
  level: number;
  timestamp: string;
  contract: string;
  tag: string;
  payload: unknown;
  /** The internal or external transaction that emitted it. */
  transactionId: number | null;
};

function eventOf(entry: Record<string, unknown>): TzktEvent | null {
  const contract = entry.contract && typeof entry.contract === "object" ? (entry.contract as { address?: unknown }).address : null;
  if (typeof entry.id !== "number" || typeof entry.level !== "number" || typeof entry.timestamp !== "string") return null;
  if (typeof contract !== "string" || typeof entry.tag !== "string") return null;
  return {
    id: entry.id,
    level: entry.level,
    timestamp: entry.timestamp,
    contract,
    tag: entry.tag,
    payload: entry.payload ?? null,
    transactionId: typeof entry.transactionId === "number" ? entry.transactionId : null,
  };
}

/**
 * The contracts' events after `afterId`, oldest first, and the chain level TzKT had indexed when it answered.
 * TzKT doesn't wait for a block to be final: the caller keeps only the events deep enough.
 */
export async function tzktContractEvents(
  contracts: string[],
  afterId: number,
  limit: number
): Promise<{ events: TzktEvent[]; head: number }> {
  const query = new URLSearchParams({ "contract.in": contracts.join(","), "id.gt": String(afterId), "sort.asc": "id", limit: String(limit) });
  const { body, level } = await tzktRequest(`/v1/contracts/events?${query}`);
  const events = (Array.isArray(body) ? (body as Record<string, unknown>[]) : []).map(eventOf).filter((event): event is TzktEvent => event !== null);
  return { events, head: level ?? (await tzktHeadLevel()) };
}

/** The newest event of the contracts at or below `maxLevel`: where a watch with no history starts. 0 when none. */
export async function tzktNewestEventId(contracts: string[], maxLevel: number): Promise<number> {
  const query = new URLSearchParams({ "contract.in": contracts.join(","), "level.le": String(maxLevel), "sort.desc": "id", limit: "1", select: "id,level" });
  const body = await get(`/v1/contracts/events?${query}`);
  const first = Array.isArray(body) ? (body[0] as { id?: unknown } | undefined) : undefined;
  return typeof first?.id === "number" ? first.id : 0;
}

/** Each transaction's operation hash and the wallet that signed the operation (an internal call's initiator). */
export async function tzktTransactionOrigins(ids: number[]): Promise<Map<number, { hash: string; signer: string | null }>> {
  const out = new Map<number, { hash: string; signer: string | null }>();
  const unique = [...new Set(ids)];
  const address = (field: unknown) =>
    field && typeof field === "object" && typeof (field as { address?: unknown }).address === "string"
      ? (field as { address: string }).address
      : null;
  for (let start = 0; start < unique.length; start += 100) {
    const batch = unique.slice(start, start + 100);
    const query = new URLSearchParams({ "id.in": batch.join(","), select: "id,hash,sender,initiator", limit: String(batch.length) });
    const body = await get(`/v1/operations/transactions?${query}`);
    for (const entry of Array.isArray(body) ? (body as Record<string, unknown>[]) : []) {
      if (typeof entry.id !== "number" || typeof entry.hash !== "string") continue;
      out.set(entry.id, { hash: entry.hash, signer: address(entry.initiator) ?? address(entry.sender) });
    }
  }
  return out;
}

/** Each address's balance in mutez. An address the chain has never seen is missing: it holds nothing. */
export async function tzktBalances(addresses: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const unique = [...new Set(addresses)];
  for (let start = 0; start < unique.length; start += 100) {
    const batch = unique.slice(start, start + 100);
    const query = new URLSearchParams({ "address.in": batch.join(","), select: "address,balance", limit: String(batch.length) });
    const body = await get(`/v1/accounts?${query}`);
    for (const entry of Array.isArray(body) ? (body as Record<string, unknown>[]) : []) {
      if (typeof entry.address === "string" && typeof entry.balance === "number") out.set(entry.address, entry.balance);
    }
  }
  return out;
}

/** The offers still holding tez, by token id, from the offers contract's `offers` big map; `filter` narrows them. */
async function openOffers(filter: string, limit: number): Promise<Map<number, OpenOffer[]>> {
  const body = await get(`/v1/contracts/${enc(TEZOS_CONTRACTS.offers)}/bigmaps/offers/keys?active=true&limit=${limit}&select=key,value${filter}`);
  // An unknown contract or map is a 404 (no offers is an empty list): never read as "no offers", which would let a
  // guard pass.
  if (!Array.isArray(body)) throw new Error("TzKT doesn't know the offers contract.");
  const out = new Map<number, OpenOffer[]>();
  for (const entry of body as { key?: unknown; value?: unknown }[]) {
    const tokenId = offerTokenOf(entry.value);
    const offer = parseOffer(entry.key, entry.value);
    if (tokenId === null || !offer) continue;
    out.set(tokenId, [...(out.get(tokenId) ?? []), offer]);
  }
  return out;
}

/** Every offer still holding tez, on any artwork, by token id. */
export const tzktAllOffers = () => openOffers("", 10_000);

/**
 * The offers still holding tez on the offers contract (open, or expired and not yet returned) for these artworks, by
 * token id. One request each 100 artworks; TzKT refuses an `.in` list of one, so a lone artwork is asked for with `=`.
 * Throws when TzKT doesn't know the contract, so Close, Retire, Burn and Delete wait.
 */
export async function tzktOffersFor(tokenIds: number[]): Promise<Map<number, OpenOffer[]>> {
  const out = new Map<number, OpenOffer[]>();
  const unique = [...new Set(tokenIds)];
  for (const id of unique) out.set(id, []);
  for (let start = 0; start < unique.length; start += 100) {
    const batch = unique.slice(start, start + 100);
    const filter = batch.length === 1 ? `&value.token_id=${batch[0]}` : `&value.token_id.in=${batch.join(",")}`;
    for (const [tokenId, offers] of await openOffers(filter, 1000)) if (out.has(tokenId)) out.set(tokenId, offers);
  }
  return out;
}

/** The artwork an offer is (or was) for: TzKT keeps a removed key's last value. Null when the offer never existed. */
export async function tzktOfferToken(offerId: number): Promise<number | null> {
  const body = await get(`/v1/contracts/${enc(TEZOS_CONTRACTS.offers)}/bigmaps/offers/keys/${offerId}`);
  return offerTokenOf(body && typeof body === "object" ? (body as { value?: unknown }).value : null);
}

/** The artwork's royalty recorded on the offers contract, in basis points; null when none is. */
export async function tzktOfferRoyalty(tokenId: number): Promise<number | null> {
  const value = await tzktBigMapValue(TEZOS_CONTRACTS.offers, "royalties", String(tokenId));
  return typeof value === "string" && /^\d{1,5}$/.test(value) ? Number(value) : null;
}

/** The offers contract's events about one artwork, newest first, each with its operation's hash. */
export async function tzktOfferEvents(tokenId: number): Promise<OfferEvent[]> {
  const query = new URLSearchParams({ contract: TEZOS_CONTRACTS.offers, "payload.token_id": String(tokenId), "sort.desc": "id", limit: "200" });
  const body = await get(`/v1/contracts/events?${query}`);
  const events = (Array.isArray(body) ? (body as Record<string, unknown>[]) : []).map(eventOf).filter((event): event is TzktEvent => event !== null);
  const origins = await tzktTransactionOrigins(events.map((event) => event.transactionId).filter((id): id is number => id !== null));
  return events.flatMap((event) => {
    const hash = event.transactionId === null ? null : origins.get(event.transactionId)?.hash;
    return hash ? [{ tag: event.tag, payload: event.payload, timestamp: event.timestamp, hash }] : [];
  });
}
