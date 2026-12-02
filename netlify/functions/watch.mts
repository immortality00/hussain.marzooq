import { absoluteUrl } from "../../lib/seo/site-url";
import { watchKey } from "../../lib/server/watch-key";

// Every 2 minutes: asks the site to run its watch — the contracts' events, and every 10 minutes the domains and the
// wallets' balances (app/api/watch/route.ts). The same request keeps one server instance warm, which is all the
// keep-warm job it replaces did. Without the key (no ADMIN_COOKIE_SECRET) the route answers 401 at once and only the
// warming happens. Scheduled functions run only on the published deploy.

const TIMEOUT_MS = 20_000;

export default async function watch() {
  const key = watchKey();
  const headers: Record<string, string> = { "user-agent": "hussain-art-watch" };
  if (key) headers.authorization = `Bearer ${key}`;
  try {
    const response = await fetch(absoluteUrl("/api/watch"), {
      method: "POST",
      headers,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status !== 202) console.error(`[watch] the site answered ${response.status}`);
  } catch (error) {
    console.error("[watch] the site did not answer:", error instanceof Error ? error.message : error);
  }
}

export const config = { schedule: "*/2 * * * *" };
