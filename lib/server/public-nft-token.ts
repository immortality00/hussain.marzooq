import type { Document } from "mongodb";
import { ipfsGatewayUrl } from "@/lib/nft/ipfs-cid";
import { licenceNameOf } from "@/lib/nft/licences";
import { FREE_MUTEZ } from "@/lib/nft/mint-fields";
import { explorerTokenUrl, explorerUrl, NETWORK_LABEL, objktTokenUrl, type TezosNetwork } from "@/lib/nft/tezos-contracts";
import { TOKEN_STATUS_LABEL, type TokenStatus } from "@/lib/nft/token-state";

// What a collector sees of an artwork minted from this site: its token on the chain, read from what the site
// stored when the chain confirmed it. Only for artworks registered here; null for any other NFT.

export type PublicNftToken = {
  network: string;
  contract: string;
  contractUrl: string;
  tokenId: number;
  tokenUrl: string;
  objktUrl: string;
  metadataUrl: string | null;
  licenceName: string | null;
  licenceUrl: string | null;
  royaltyPercent: number | null;
  commercialRights: "offered" | "sold" | null;
  free: boolean;
  state: TokenStatus | null;
  history: { text: string; url: string | null }[];
};

const STATES = Object.keys(TOKEN_STATUS_LABEL) as TokenStatus[];
const record = (value: unknown) => (value && typeof value === "object" ? (value as Record<string, unknown>) : {});

function historyOf(value: unknown): PublicNftToken["history"] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const { text, uri } = record(entry);
    if (typeof text !== "string" || !text.trim()) return [];
    const url = typeof uri === "string" ? (uri.startsWith("https://") ? uri : ipfsGatewayUrl(uri)) : null;
    return [{ text, url }];
  });
}

/** `state` is the token's state worked out from its chain facts as the page renders; without it, the stored one. */
export function publicNftToken(doc: Document, state?: TokenStatus | null): PublicNftToken | null {
  const nft = record(doc.nft);
  const onchain = record(nft.onchain);
  const chain = record(nft.chain);
  const mint = record(doc.mint);
  const tokenId = onchain.tokenId;
  if (typeof tokenId !== "number" || !Number.isInteger(tokenId) || typeof onchain.contract !== "string") return null;

  const network = onchain.network === "mainnet" ? "mainnet" : "shadownet";
  const licenceUrl = ipfsGatewayUrl(mint.licenceUri);
  return {
    network: `Tezos · ${NETWORK_LABEL[network as TezosNetwork]}`,
    contract: onchain.contract,
    contractUrl: explorerUrl(onchain.contract),
    tokenId,
    tokenUrl: explorerTokenUrl(tokenId),
    objktUrl: objktTokenUrl(tokenId),
    metadataUrl: ipfsGatewayUrl(onchain.metadataUri),
    licenceName: licenceUrl && typeof mint.licenceVersion === "string" ? licenceNameOf(mint.licenceVersion) : null,
    licenceUrl,
    royaltyPercent: typeof mint.royaltyPercent === "number" ? mint.royaltyPercent : null,
    commercialRights: typeof mint.commercialFloorMutez === "number" ? (chain.commercial === true ? "sold" : "offered") : null,
    free: mint.free === true || mint.floorMutez === FREE_MUTEZ,
    state: state ?? (STATES.includes(chain.state as TokenStatus) ? (chain.state as TokenStatus) : null),
    history: historyOf(nft.history),
  };
}
