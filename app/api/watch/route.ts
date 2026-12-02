import { after } from "next/server";
import { noStoreJson } from "@/app/api/_lib/common";
import { withRouteErrors } from "@/app/api/_lib/route-errors";
import { consumeFixedWindowRateLimit } from "@/lib/server/request-guards";
import { hasWatchKey } from "@/lib/server/watch-key";
import { runWatch } from "@/lib/server/watch/run";

export const dynamic = "force-dynamic";

// The scheduled watch (netlify/functions/watch.mts) calls this every 2 minutes with its key. Anything else gets 401
// before the database is touched. A leaked key can start at most 10 runs in 10 minutes, and runs never overlap (the
// lease in runWatch). The work runs after the answer, inside the same invocation (Netlify waits for it).

const RUNS_PER_WINDOW = 10;
const WINDOW_MS = 10 * 60_000;

async function handlePost(request: Request) {
  if (!hasWatchKey(request.headers.get("authorization"))) {
    return noStoreJson({ ok: false, error: "Not allowed." }, { status: 401 });
  }

  const limit = await consumeFixedWindowRateLimit({ bucket: "watch", key: "all", limit: RUNS_PER_WINDOW, windowMs: WINDOW_MS });
  if (limit.limited) return noStoreJson({ ok: false, error: "Too many runs." }, { status: 429 });

  after(() => runWatch());
  return noStoreJson({ ok: true }, { status: 202 });
}

export const POST = withRouteErrors(handlePost);
