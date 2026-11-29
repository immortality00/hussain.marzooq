import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";

// Every read of the chain, through TzKT's public API (free, no key). Server only: the browser never
// asks TzKT. Errors say "TzKT" so routes can answer 502 with the reason.

const TIMEOUT_MS = 10_000;

async function get(path: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`${TEZOS_CONTRACTS.tzktApi}${path}`, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new Error(`TzKT did not answer: ${error instanceof Error ? error.message : "network error"}`);
  }
  if (response.status === 204 || response.status === 404) return null;
  if (!response.ok) throw new Error(`TzKT answered ${response.status}.`);
  return response.json().catch(() => {
    throw new Error("TzKT returned something the site cannot read.");
  });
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

/** Several keys of a big map in one request each 100 keys: the active ones, by key. */
export async function tzktBigMapValues(contract: string, map: string, keys: string[]): Promise<Map<string, unknown>> {
  const out = new Map<string, unknown>();
  for (let start = 0; start < keys.length; start += 100) {
    const batch = keys.slice(start, start + 100).map(enc).join(",");
    const body = await get(`/v1/contracts/${enc(contract)}/bigmaps/${enc(map)}/keys?active=true&limit=10000&select=key,value&key.in=${batch}`);
    if (!Array.isArray(body)) continue;
    for (const entry of body as { key?: unknown; value?: unknown }[]) {
      if (typeof entry.key === "string") out.set(entry.key, entry.value);
    }
  }
  return out;
}

/** Whether TzKT has indexed an operation yet: it does so a few seconds after the node has the block. */
export async function tzktOperationIndexed(hash: string): Promise<boolean> {
  const body = await get(`/v1/operations/${enc(hash)}`);
  return Array.isArray(body) && body.length > 0;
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
