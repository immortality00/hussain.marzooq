import { createHash, createHmac, timingSafeEqual } from "node:crypto";

// The scheduled watch's key: an HMAC of a fixed label with ADMIN_COOKIE_SECRET, so the job needs no secret of its own
// (the form token derives its key the same way). netlify/functions/watch.mts sends it; /api/watch refuses anything
// else before touching the database. Rotating ADMIN_COOKIE_SECRET rotates it. Relative imports only: the Netlify
// function bundle cannot resolve "@/".

const LABEL = "hussain-art:watch:v1";
const KEY_PATTERN = /^Bearer ([0-9a-f]{64})$/;

export function watchKey(): string | null {
  const base = (process.env.ADMIN_COOKIE_SECRET ?? "").trim();
  return base ? createHmac("sha256", base).update(LABEL).digest("hex") : null;
}

/** Whether an Authorization header carries the watch key. Both sides are hashed first, so the comparison takes the
 * same time whatever was sent. */
export function hasWatchKey(header: string | null): boolean {
  const key = watchKey();
  const given = header ? KEY_PATTERN.exec(header.trim())?.[1] : undefined;
  if (!key || !given) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(given), digest(key));
}
