import { BEACON_RELAY_NODES, TEZOS_CONTRACTS } from "./nft/tezos-contracts";

// The Content-Security-Policy, built once for the public site and once for the admin. Dependency-free
// apart from the contract constants, so next.config.ts can import it. Why each host is here: next.config.ts.

/** The admin's wallet (NFT minting) talks to the Tezos node and to Beacon's relay servers. */
export const ADMIN_WALLET_HOSTS = [new URL(TEZOS_CONTRACTS.rpcUrl).origin, ...BEACON_RELAY_NODES];

export function contentSecurityPolicy({ isDev, admin }: { isDev: boolean; admin: boolean }) {
  const connect = [
    "'self'",
    "https://api.cloudinary.com",
    "https://res.cloudinary.com",
    "https://uploads.pinata.cloud",
    "https://*.goatcounter.com",
    ...(admin ? ADMIN_WALLET_HOSTS : []),
    ...(isDev ? ["ws:", "http://localhost:*"] : []),
  ];
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' https://gc.zgo.at${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://res.cloudinary.com https://*.goatcounter.com",
    "media-src 'self' blob: https://res.cloudinary.com",
    "font-src 'self' data:",
    `connect-src ${connect.join(" ")}`,
    "frame-src https://www.openstreetmap.org https://www.youtube-nocookie.com https://player.vimeo.com https://www.instagram.com",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}
