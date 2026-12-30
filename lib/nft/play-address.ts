import { SITE_URL } from "../seo/site-url";

// Where an interactive artwork's page runs. It is code, so on the live site it has an address of its own,
// play.hussain.art, sealed off from hussain.art and its sign-in; netlify.toml sends everything else there to
// hussain.art. A test site serves it from its own address: the page's headers seal it there too. Relative import:
// next.config.ts reads this.

const LIVE_SITE = "https://hussain.art";
export const PLAY_HOST = "https://play.hussain.art";

/** "" on a test site: the page's own address. */
const playOrigin = (site: string) => (site === LIVE_SITE ? PLAY_HOST : "");

export const isFolderCid = (value: unknown): value is string => typeof value === "string" && /^bafybei[a-z2-7]{52}$/.test(value);

export const playUrl = (cid: string, site: string = SITE_URL) => `${playOrigin(site)}/play/${cid}`;

/** What the site's own policy allows as a frame, and to be asked whether it is there. */
export const playSource = (site: string = SITE_URL) => playOrigin(site) || "'self'";

/**
 * The page's headers. `sandbox` gives it an origin of its own even when it is opened directly: it can't read a cookie,
 * a sign-in or anything of the site. It may run its own script, draw, and load pictures from hussain.art (its weather
 * arrives as one): no request, no form, no window, no other page's frame.
 */
export function playHeaders(site: string = SITE_URL): Record<string, string> {
  const live = site === LIVE_SITE;
  return {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": [
      "default-src 'none'",
      "script-src 'unsafe-inline'",
      "style-src 'unsafe-inline'",
      `img-src ${LIVE_SITE} data: blob:`,
      "base-uri 'none'",
      "form-action 'none'",
      `frame-ancestors ${live ? LIVE_SITE : "'self'"}`,
      "sandbox allow-scripts",
    ].join("; "),
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex, nofollow",
    // The window asks whether the page is there before it shows it.
    ...(live ? { "Access-Control-Allow-Origin": LIVE_SITE } : {}),
  };
}
