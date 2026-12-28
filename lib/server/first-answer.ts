// One read from a public service (TzKT, objkt), asked again while nothing has come back. A connection lost on the way is
// otherwise noticed only once the whole wait is over: measured on a phone's hotspot, 3 of 50 were, each a failed read
// after 10 seconds. Earlier tries stay open, so a slow answer still counts. For reads only: a read may be asked three times.

const ASK_AGAIN_MS = 2_500;
const AFTER_FAILURE_MS = 250;
const TRIES = 3;

/** What the promise gives within `ms`, else null. */
async function within<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

/** The first answer of up to three tries, all within `withinMs`; with none, the last try's reason. */
export async function firstAnswer(ask: (signal: AbortSignal) => Promise<Response>, withinMs: number): Promise<Response> {
  const signal = AbortSignal.timeout(withinMs);
  const tries: Promise<Response>[] = [];
  while (tries.length < TRIES - 1) {
    tries.push(ask(signal));
    const answered = Promise.any(tries).catch(() => within(new Promise<never>(() => {}), AFTER_FAILURE_MS));
    const answer = await within(answered, ASK_AGAIN_MS);
    if (answer) return answer;
  }
  tries.push(ask(signal));
  return Promise.any(tries).catch((error: unknown) => {
    throw error instanceof AggregateError ? error.errors.at(-1) : error;
  });
}

/** Why a read got no answer, with the network's own code when it gives one: "fetch failed (UND_ERR_CONNECT_TIMEOUT)". */
export function noAnswerReason(error: unknown): string {
  if (!(error instanceof Error)) return "network error";
  const code = (error.cause as { code?: unknown } | undefined)?.code;
  return typeof code === "string" ? `${error.message} (${code})` : error.message;
}
