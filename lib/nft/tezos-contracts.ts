// The Tezos contracts the site talks to. Constants in code, never database values:
// a changed address is a code change, reviewed and tested (test/nft/tezos-contracts.test.ts).
// Source and deployment record: github.com/immortality00/hussain-nft-contracts.

export type TezosNetwork = "shadownet" | "mainnet";

/** The services the site reads one network through. */
type NetworkServices = {
  /** The nodes the browser's wallet code reads (lib/client/tezos-rpc.ts, security header: connect-src): the second
   * takes over whenever the first fails. */
  rpcUrls: readonly [string, string];
  /** TzKT's API: only the server reads the chain here. */
  tzktApi: string;
  /** TzKT's explorer, for links. */
  explorer: string;
  /** objkt on this network: each token's marketplace page. */
  objkt: string;
  /** objkt's public data API on this network (server only): resale listings and marketplace events, from every
   * Tezos marketplace its indexer follows. */
  objktData: string;
  /** objkt's marketplace (v6.2, the same code on Shadownet and mainnet): a collector's listing of an artwork minted
   * here is bought on the site through its `fulfill_ask` (NFT3h). */
  objktMarketplace: string;
  /** objkt's wrapped tez (oXTZ, an FA1.2 token worth exactly its tez): what its auctions and many of its offers pay
   * in, the royalty included. The payout contract passes tez on by itself; this waits there until it is sent on. */
  wrappedTez: string;
};

/** The four contracts deployed on one network. */
type Deployment = {
  /** The tag in the contracts' repository this deployment was built from. */
  tag: string;
  payout: string;
  collection: string;
  /** The sale contract a purchase names: the collection's `buy` hands over the copies and asks it to record the sale. */
  sale: string;
  /** The offers contract (NFT3i): a collector's offer for a copy, listed or not, held there until it ends. A sale
   * contract the collection accepts, like the sale. */
  offers: string;
  /** The collection's admin wallet: the creator written into every token's metadata. */
  creator: string;
  /** From when offers on it can have been made on objkt: a moment before the collection was deployed. */
  since: string;
};

export type TezosContracts = { network: TezosNetwork } & NetworkServices & Deployment;

// Nodes measured 2026-12-24 over a day (openchainbench.com): the Tezos Foundation's answered every request, TzKT's
// 99.7%. The wallet reads one only before it opens, so a node that is down delays a purchase and never loses money.
export const SERVICES: Record<TezosNetwork, NetworkServices> = {
  mainnet: {
    rpcUrls: ["https://rpc.tzbeta.net", "https://rpc.tzkt.io/mainnet"],
    tzktApi: "https://api.tzkt.io",
    explorer: "https://tzkt.io",
    objkt: "https://objkt.com",
    objktData: "https://data.objkt.com/v3/graphql",
    objktMarketplace: "KT1SwbTqhSKF6Pdokiu1K4Fpi17ahPPzmt1X",
    wrappedTez: "KT1TjnZYs5CGLbmV6yuW169P8Pnr9BiVwwjz",
  },
  shadownet: {
    rpcUrls: ["https://rpc.shadownet.teztnets.com", "https://rpc.tzkt.io/shadownet"],
    tzktApi: "https://api.shadownet.tzkt.io",
    explorer: "https://shadownet.tzkt.io",
    objkt: "https://shadownet.objkt.com",
    objktData: "https://data.shadownet.objkt.com/v3/graphql",
    objktMarketplace: "KT1UErZCry4DLRwqwWon5tECgpKRaMfQ5yEP",
    wrappedTez: "KT1PyHgWFPc7ig1qTdREquR1tz16o9Vzh8Bc",
  },
};

const DEPLOYED: Record<TezosNetwork, Deployment | null> = {
  mainnet: {
    tag: "tezos-mainnet-v1",
    // All four deployed 2026-12-31 (NFT3e), each checked against its build before the next was signed.
    payout: "KT1Myixw9cBoNaxZZAsaw6Q99jAkWjyXiVuo",
    collection: "KT198XrVhAsJvdkDLLsCamEDFKZbh63VkTJ5",
    sale: "KT1Ld3swq4RtoG71fFsRd5KstwaSHMc9dYJS",
    offers: "KT1S6vHT4xSpWNQpNchCAcMr9QU4PkR7a6j4",
    // immortality00.tez, Hussain's own wallet since 2023: objkt shows the works on his profile.
    creator: "tz1StYS1q3S8kiArtEdx6TxKb446zabfkhz6",
    since: "2026-12-31T12:00:00Z",
  },
  shadownet: {
    tag: "tezos-shadownet-v6",
    // All four deployed 2026-12-25 (NFT3e): the same code mainnet runs.
    payout: "KT1XoSkVVZVZFrrkCHNMDghGSeaRf6ar33Hn",
    collection: "KT1EHQxNvX3x6AZFswgsdKrBUdcQZFgTSdFs",
    sale: "KT1HjKRSG1RHakNzZctea8GCmB3m6LxHqKnX",
    offers: "KT1KvahtJiMQ4rYiex9n8tcLfVurdMVKPR44",
    creator: "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP",
    since: "2026-12-25T00:00:00Z",
  },
};

/** The network hussain.art itself runs on. */
const LIVE_NETWORK = "mainnet" as TezosNetwork;

/**
 * The live network, unless a test setup asks for the test one (NEXT_PUBLIC_TEZOS_NETWORK=shadownet: dev:test, the
 * e2e server, the unit tests). That variable can only ever pick the test network, and a misspelt one stops the server
 * instead of quietly choosing the live network.
 */
export function chooseNetwork(asked: string | undefined, live: TezosNetwork = LIVE_NETWORK): TezosNetwork {
  if (!asked) return live;
  if (asked !== "shadownet") throw new Error(`NEXT_PUBLIC_TEZOS_NETWORK is "${asked}": it can only be shadownet, or left out for the live network.`);
  return asked;
}

export function contractsOn(network: TezosNetwork): TezosContracts {
  const deployment = DEPLOYED[network];
  if (!deployment) throw new Error(`No contracts are deployed on ${network}.`);
  return { network, ...SERVICES[network], ...deployment };
}

export const TEZOS_CONTRACTS = contractsOn(chooseNetwork(process.env.NEXT_PUBLIC_TEZOS_NETWORK));

export const TOKEN_SYMBOL = "HART";

/** Tenderbake makes a block final once two blocks sit on top of it: a registration counts only from then on
 * (the server's check), and the mint window counts the blocks toward it. */
export const FINAL_DEPTH = 2;

// TzKT's free API is used on the condition that the site says so, with a link to tzkt.io (its terms:
// "Powered by TzKT API", "Built with TzKT API" or "Data provided by TzKT API").
export const TZKT_CREDIT = { text: "Data provided by TzKT API", href: "https://tzkt.io" } as const;

export const NETWORK_LABEL: Record<TezosNetwork, string> = { shadownet: "Shadownet", mainnet: "Mainnet" };

// Beacon's relay servers (@ecadlabs/beacon-transport-matrix 4.8.5-ecad): Kukai Web, Temple Mobile and
// Umami pair through them. Re-read node_modules after any wallet-library upgrade.
export const BEACON_RELAY_NODES = Array.from({ length: 8 }, (_, i) => `https://beacon-node-${i + 1}.octez.io`);

// WalletConnect (@walletconnect/core 2.26.0, inside Beacon's WalletConnect transport): phone wallets such as
// Kukai Mobile pair through its relay (Beacon falls back to the .com one); its verify service checks the site's
// address in a hidden frame, and its event service receives the connection's events. Re-read node_modules
// after any wallet-library upgrade.
export const WALLETCONNECT_RELAY = "wss://relay.walletconnect.org";
export const WALLETCONNECT_CONNECT_HOSTS = [
  WALLETCONNECT_RELAY,
  "wss://relay.walletconnect.com",
  "https://verify.walletconnect.org",
  "https://verify.walletconnect.com",
  "https://pulse.walletconnect.org",
];
export const WALLETCONNECT_FRAME_HOSTS = ["https://verify.walletconnect.org", "https://verify.walletconnect.com"];

const BASE58 = "[1-9A-HJ-NP-Za-km-z]";
const CONTRACT_ADDRESS = new RegExp(`^KT1${BASE58}{33}$`);
const WALLET_ADDRESS = new RegExp(`^tz[1-4]${BASE58}{33}$`);

export const isContractAddress = (value: string) => CONTRACT_ADDRESS.test(value);
export const isWalletAddress = (value: string) => WALLET_ADDRESS.test(value);

/** A wallet or contract address cut to its ends, for sentences (tz1YQYn…dEsAP). */
export const shortWallet = (address: string) => `${address.slice(0, 7)}…${address.slice(-5)}`;

export const explorerUrl = (addressOrHash: string) => `${TEZOS_CONTRACTS.explorer}/${addressOrHash}`;
export const explorerTokenUrl = (tokenId: number) =>
  `${TEZOS_CONTRACTS.explorer}/${TEZOS_CONTRACTS.collection}/tokens/${tokenId}`;
export const objktTokenUrl = (tokenId: number) =>
  `${TEZOS_CONTRACTS.objkt}/tokens/${TEZOS_CONTRACTS.collection}/${tokenId}`;
