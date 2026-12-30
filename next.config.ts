import type { NextConfig } from "next";
import { IMAGE_DEVICE_SIZES, IMAGE_SIZES } from "./lib/image-sizes";
import { contentSecurityPolicy } from "./lib/content-security";
import { liveBuildProblem } from "./lib/nft/live-build";

const isDev = process.env.NODE_ENV !== "production";

// hussain.art is the one place that takes real money: a build of it set up wrongly stops here, and the site that is
// already live stays as it is.
const problem = liveBuildProblem(process.env);
if (problem) throw new Error(problem);

/**
 * Content-Security-Policy.
 *
 * External surfaces this app legitimately loads:
 * - Cloudinary CDN images: res.cloudinary.com (custom image loader).
 * - Cloudinary uploads: signed direct POSTs to api.cloudinary.com (admin and the
 *   public testimonial review form share one uploader).
 * - Pinata uploads: an NFT's original, display version and thumbnail go from the admin
 *   browser straight to uploads.pinata.cloud through a short-lived link (connect-src).
 * - OpenStreetMap embed: read-only map iframe (www.openstreetmap.org) on the
 *   testimonials page showing each reviewer's city — needs frame-src.
 * - Cloudinary video: <video> elements stream from res.cloudinary.com (showreel,
 *   videography grid, lightbox) — needs media-src (no media-src falls back to
 *   default-src 'self' and silently blocks every video).
 * - Video embeds: YouTube (youtube-nocookie.com) and Vimeo (player.vimeo.com)
 *   iframes from toEmbedUrl (showreel embed, lightbox) — need frame-src.
 * - Instagram post embeds: www.instagram.com iframes on the dancing page
 *   (admin-picked post/reel URLs via toInstagramEmbedUrl) — need frame-src.
 * - GoatCounter Analytics: the pinned count.v5.js from gc.zgo.at (script-src; its
 *   integrity hash makes the browser refuse any other file) sending a cookieless
 *   pageview beacon to {code}.goatcounter.com/count (img-src pixel + connect-src
 *   sendBeacon fallback). Public pages only, loaded by SiteAnalytics when
 *   NEXT_PUBLIC_GOATCOUNTER_CODE is set. The /admin/analytics dashboard reads
 *   GoatCounter's API server-side, so it is not a CSP surface.
 * - The Tezos wallet (minting in the admin, buying on the NFT page): a Tezos node and its
 *   backup (TEZOS_CONTRACTS.rpcUrls), Beacon's relay servers (beacon-node-1…8.octez.io) and,
 *   for phone wallets, WalletConnect's relay, verify service and event service
 *   (connect-src), plus its verify frame (frame-src). They are places a page may
 *   connect to, never sources of script. Every page carries them: a browser keeps
 *   the policy of the page a visit started on, and the site's in-app navigation
 *   never reloads it.
 * - Interactive artworks: an NFT's own page, framed from play.hussain.art (frame-src; connect-src asks
 *   whether it is there first). On a test site it comes from the site itself.
 * - Fonts are self-hosted (geist via next/font) — no external font origin.
 *
 * `script-src` keeps 'unsafe-inline': Next's App Router injects inline hydration
 * scripts, and nonce-based CSP is impractical on this Netlify/App-Router setup
 * (a wrong nonce silently breaks hydration). Three.js does NOT need 'unsafe-eval'
 * in production — only Next's dev/HMR runtime does, so it's added dev-only, along
 * with the HMR websocket origins in connect-src.
 */
/**
 * Baseline security headers. Applied to every route.
 */
const securityHeaders = [
  // Clickjacking: stop the site (and the admin panel) being framed.
  { key: "X-Frame-Options", value: "DENY" },
  // Stop browsers guessing content types.
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Don't leak full URLs to third parties.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Nothing on this site needs these.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  // Force HTTPS for a year (Netlify already serves HTTPS).
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    globalNotFound: true,
  },
  env: {
    NEXT_PUBLIC_ADMIN_BUILD: process.env.DEPLOY_ID ?? process.env.COMMIT_REF ?? "dev",
  },
  images: {
    // Resizing happens at Cloudinary's CDN, not in Next's optimizer.
    // See lib/cloudinary-image-loader.ts for why.
    loader: "custom",
    loaderFile: "./lib/cloudinary-image-loader.ts",
    deviceSizes: IMAGE_DEVICE_SIZES,
    imageSizes: IMAGE_SIZES,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
    ],
  },
  async redirects() {
    return [
      {
        source: "/admin/blog/:id((?!new$|edit$)[0-9a-fA-F]{24})",
        destination: "/admin/blog/edit?id=:id",
        permanent: false,
      },
    ];
  },
  async headers() {
    return [
      {
        // One policy for every page, the admin's included (lib/content-security.ts says why).
        // An interactive artwork's page (/play/…) is the one exception: it sends its own (lib/nft/play-address.ts).
        source: "/:path((?!play/).*)",
        headers: [...securityHeaders, { key: "Content-Security-Policy", value: contentSecurityPolicy({ isDev }) }],
      },
      {
        source: "/admin/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
      {
        // Private client galleries must never be indexed.
        source: "/g/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
      {
        // Brand assets are unversioned, so replacing one means renaming the file.
        source: "/brand/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        source: "/globe/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ];
  },
};

export default nextConfig;
