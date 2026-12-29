import { utcDate } from "@/lib/watch-message";
import type { SourceResult } from "@/lib/watch-findings";

// Every 10 minutes: the day the site's Pinata key ends. Without one nothing can be minted, and nothing else would say so
// before a mint fails. The day is written inside the key, so nothing is asked of Pinata, whose free plan counts requests.

const WARN_BEFORE_MS = 30 * 24 * 60 * 60_000;
const MINTED = "Artworks already minted stay as they are.";
const NEW_ONE = "Make a new key at Pinata (Files: Write), put it in Netlify as PINATA_JWT, then deploy your site again.";

/** When a key ends, as the key itself says; null when it doesn't. */
export function keyEnd(key: string): number | null {
  try {
    const { exp } = JSON.parse(Buffer.from(key.split(".")[1] ?? "", "base64url").toString("utf8")) as { exp?: unknown };
    return typeof exp === "number" && Number.isFinite(exp) ? exp * 1000 : null;
  } catch {
    return null;
  }
}

export async function checkKeys(now: Date): Promise<SourceResult> {
  const end = keyEnd((process.env.PINATA_JWT ?? "").trim());
  if (end === null || end - now.getTime() > WARN_BEFORE_MS) return { ok: true, findings: [] };
  return {
    ok: true,
    findings: [
      {
        key: "key:pinata",
        ...(end > now.getTime()
          ? { title: `Your Pinata key ends on ${utcDate(end)}`, text: `After that day you can't mint on your site. ${MINTED} ${NEW_ONE}` }
          : { title: "Your Pinata key has ended", text: `You can't mint on your site until it has a new one. ${MINTED} ${NEW_ONE}` }),
        solved: { title: "Your site has a new Pinata key", text: "You can mint as usual." },
      },
    ],
  };
}
