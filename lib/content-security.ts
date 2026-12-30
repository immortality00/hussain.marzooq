import { playSource } from "./nft/play-address";
import { BEACON_RELAY_NODES, TEZOS_CONTRACTS, WALLETCONNECT_CONNECT_HOSTS, WALLETCONNECT_FRAME_HOSTS } from "./nft/tezos-contracts";

// The Content-Security-Policy: one for every page. A browser keeps the policy of the page a visit started on
// for the whole visit — the site's in-app navigation never reloads it — so a host any page needs is allowed on
// all of them (proven 2026-11-30: on /admin/sign-in reached in-app from /nft, the wallet's hosts were refused).
// Dependency-free apart from the contract constants, so next.config.ts can import it. Why each host is here:
// next.config.ts.

/** The wallet (minting in the admin, buying on the NFT page) talks to a Tezos node (or its backup), Beacon's relays and
 * WalletConnect. */
export const WALLET_HOSTS = [
  ...TEZOS_CONTRACTS.rpcUrls.map((url) => new URL(url).origin),
  ...BEACON_RELAY_NODES,
  ...WALLETCONNECT_CONNECT_HOSTS,
];

export function contentSecurityPolicy({ isDev }: { isDev: boolean }) {
  const connect = [
    "'self'",
    "https://api.cloudinary.com",
    "https://res.cloudinary.com",
    "https://uploads.pinata.cloud",
    "https://*.goatcounter.com",
    playSource(),
    ...WALLET_HOSTS,
    ...(isDev ? ["ws:", "http://localhost:*"] : []),
  ].filter((source, i, all) => all.indexOf(source) === i);
  const frames = [
    playSource(),
    "https://www.openstreetmap.org",
    "https://www.youtube-nocookie.com",
    "https://player.vimeo.com",
    "https://www.instagram.com",
    ...WALLETCONNECT_FRAME_HOSTS,
  ];
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' https://gc.zgo.at${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://res.cloudinary.com https://*.goatcounter.com",
    "media-src 'self' blob: https://res.cloudinary.com",
    "font-src 'self' data:",
    `connect-src ${connect.join(" ")}`,
    `frame-src ${frames.join(" ")}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}
