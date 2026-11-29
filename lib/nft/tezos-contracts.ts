// The Tezos contracts the site talks to. Constants in code, never database values:
// a changed address is a code change, reviewed and tested (test/nft/tezos-contracts.test.ts).
// Source and deployment record: github.com/immortality00/hussain-nft-contracts.

export type TezosNetwork = "shadownet" | "mainnet";

export type TezosContracts = {
  network: TezosNetwork;
  tag: string;
  payout: string;
  collection: string;
  sale: string;
  /** The collection's admin wallet: the creator written into every token's metadata. */
  creator: string;
  /** The node the admin browser's wallet code talks to (security header: connect-src). */
  rpcUrl: string;
  /** TzKT's API: only the server reads the chain here. */
  tzktApi: string;
  /** TzKT's explorer, for links. */
  explorer: string;
  /** objkt on this network: each token's marketplace page. */
  objkt: string;
};

export const TEZOS_CONTRACTS: TezosContracts = {
  network: "shadownet",
  tag: "tezos-shadownet-v2",
  payout: "KT1MMHoyb2hmQet7FcSJ9UvMqDtXf8PEuyPT",
  collection: "KT19Dsj3JFbFcAujxgmLSiTuT2TxH7WHqyJx",
  sale: "KT1FJAwejtFW4z8V81LBCkuMBDuBRdJU3b73",
  creator: "tz1YQYn8X4XbLVwA8rtSXahJrej8Gd6dEsAP",
  rpcUrl: "https://rpc.shadownet.teztnets.com",
  tzktApi: "https://api.shadownet.tzkt.io",
  explorer: "https://shadownet.tzkt.io",
  objkt: "https://shadownet.objkt.com",
};

export const TOKEN_SYMBOL = "HART";

// TzKT's free API is used on the condition that the site says so, with a link to tzkt.io (its terms:
// "Powered by TzKT API", "Built with TzKT API" or "Data provided by TzKT API").
export const TZKT_CREDIT = { text: "Data provided by TzKT API", href: "https://tzkt.io" } as const;

export const NETWORK_LABEL: Record<TezosNetwork, string> = { shadownet: "Shadownet", mainnet: "Mainnet" };

// Beacon's relay servers (@ecadlabs/beacon-transport-matrix 4.8.5-ecad): Kukai Web, Temple Mobile and
// Umami pair through them. Re-read node_modules after any wallet-library upgrade.
export const BEACON_RELAY_NODES = Array.from({ length: 8 }, (_, i) => `https://beacon-node-${i + 1}.octez.io`);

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
