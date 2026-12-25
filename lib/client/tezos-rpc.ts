import { HttpBackend, HttpResponseError, type HttpRequestOptions } from "@taquito/http-utils";
import { RpcClient } from "@taquito/rpc";

// The Tezos node the wallet code reads (a contract's script, the simulation before the wallet opens), with a second
// node behind it: a free node can be down for minutes, and nobody should be stopped from buying meanwhile. Nothing is
// sent through either one: the wallet sends the operation through its own node. Loaded with the wallet code only.

/** How long the first node has to answer before the second is asked (Taquito's own limit is 30 s). */
export const FIRST_NODE_TIMEOUT_MS = 12_000;
/** After it failed, the second node is asked first for this long, so a purchase doesn't wait again on every read. */
export const FAILED_NODE_REST_MS = 60_000;

/**
 * True when the node itself is the problem (unreachable, too slow, overloaded, refusing the site), not the question.
 * The chain's own refusals come as a 500 too, with the protocol's reason in it (an empty wallet: `[{"id":"proto.026-
 * PtUSHuai.implicit.empty_implicit_contract",…}]`): that is an answer, and any other node gives the same one.
 */
function nodeFailed(error: unknown) {
  if (!(error instanceof HttpResponseError)) return true;
  const status: number = error.status;
  if (status >= 500) return !/"id"\s*:\s*"proto\./.test(error.body);
  return status === 429 || status === 401 || status === 403;
}

class BackupBackend extends HttpBackend {
  private firstRestsUntil = 0;

  constructor(private readonly nodes: readonly [string, string]) {
    super();
  }

  async createRequest<T>(options: HttpRequestOptions, data?: object | string): Promise<T> {
    const [first, second] = this.nodes;
    const at = (node: string, timeout?: number) =>
      super.createRequest<T>({ ...options, url: node + options.url.slice(first.length), timeout: options.timeout ?? timeout }, data);
    if (Date.now() < this.firstRestsUntil) {
      try {
        return await at(second);
      } catch (error) {
        if (options.signal?.aborted || !nodeFailed(error)) throw error;
        return at(first);
      }
    }
    try {
      return await at(first, FIRST_NODE_TIMEOUT_MS);
    } catch (error) {
      if (options.signal?.aborted || !nodeFailed(error)) throw error;
      this.firstRestsUntil = Date.now() + FAILED_NODE_REST_MS;
      return at(second);
    }
  }
}

export const nodeWithBackup = (nodes: readonly [string, string]) => new RpcClient(nodes[0], "main", new BackupBackend(nodes));
