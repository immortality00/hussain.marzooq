import type { Db } from "mongodb";
import { textToHex } from "@/lib/nft/ipfs-cid";
import { objktTokenUrl, TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { findRegistration } from "./nft-chain";
import { moveDraft, type NftDraftDoc, type OnchainRecord } from "./nft-drafts";
import { markMinted } from "./nft-pinned";
import { tzktStorage, type TzktTransaction } from "./tzkt";

// The chain side of a draft: is its registration final, and does it hold exactly what the draft built?

export const OPERATION_HASH = /^o[1-9A-HJ-NP-Za-km-z]{50}$/;

export type ConfirmResult =
  /** Not final yet; once it has landed, its block and the chain's latest (for the progress view). */
  | { state: "pending"; level?: number; head?: number }
  | { state: "failed"; error: string }
  | { state: "mismatch"; error: string }
  | { state: "registered"; draft: NftDraftDoc }
  | { state: "saved"; draft: NftDraftDoc };

const secondsOf = (value: unknown) =>
  typeof value === "string" && !Number.isNaN(Date.parse(value)) ? Math.floor(Date.parse(value) / 1000) : null;
const natOrNull = (value: unknown) => (value === null ? null : typeof value === "string" ? Number(value) : NaN);

/** The registration's parameters as TzKT shows them, against what the draft built. Empty = they match. */
export function registrationMismatch(op: TzktTransaction, draft: NftDraftDoc): string[] {
  const value = op.value && typeof op.value === "object" ? (op.value as Record<string, unknown>) : {};
  const want = draft.registration;
  if (!want || !draft.mint) return ["the draft has no build"];
  const problems: string[] = [];
  if (value.metadata_uri !== textToHex(draft.mint.metadataUri)) problems.push("metadata link");
  if (natOrNull(value.cap) !== want.cap) problems.push("edition size");
  if (natOrNull(value.floor) !== want.floorMutez) problems.push("floor");
  if (natOrNull(value.commercial_floor) !== want.commercialFloorMutez) problems.push("commercial floor");
  const end = value.mint_end === null ? null : secondsOf(value.mint_end);
  if (end !== (want.mintEnd === null ? null : secondsOf(want.mintEnd))) problems.push("end");
  return problems;
}

export async function confirmDraft(db: Db, draft: NftDraftDoc, operationHash: string | null): Promise<ConfirmResult> {
  if (draft.state === "saved") return { state: "saved", draft };
  if (draft.state === "registered") return { state: "registered", draft };
  if (draft.state === "open" || !draft.mint) return { state: "failed", error: "This mint has no metadata yet." };

  if (operationHash && draft.state === "built") {
    draft = (await moveDraft(db, draft._id, ["built"], { state: "submitted", operationHash, submittedAt: new Date() })) ?? draft;
  }

  const check = await findRegistration(draft.mint!.metadataUri);
  if (check.state === "none") return { state: "pending" };
  if (check.state === "waiting") return { state: "pending", level: check.level, head: check.head };
  if (check.state === "failed") {
    return { state: "failed", error: `The chain refused the mint${check.errors.length ? ` (${check.errors.join(", ")})` : ""}.` };
  }

  const storage = await tzktStorage(TEZOS_CONTRACTS.collection);
  const problems = registrationMismatch(check.op, draft);
  if (check.op.sender !== storage?.administrator) problems.push("sender");
  if (problems.length) {
    return { state: "mismatch", error: `The chain holds this artwork with a different ${problems.join(", ")}. Nothing was saved.` };
  }

  const onchain: OnchainRecord = {
    chain: "tezos",
    network: TEZOS_CONTRACTS.network,
    contract: TEZOS_CONTRACTS.collection,
    tokenId: check.tokenId,
    operationHash: check.op.hash,
    metadataUri: draft.mint!.metadataUri,
    registeredAt: new Date().toISOString(),
  };
  const registered = await moveDraft(db, draft._id, ["built", "submitted"], { state: "registered", onchain });
  if (!registered) return { state: "pending" };
  await markMinted(draft.mint!);
  return { state: "registered", draft: registered };
}

/** The `nft` fields a site-minted artwork starts with: not listed yet, every copy left. */
export function siteMintedNft(draft: NftDraftDoc) {
  const { mint, onchain, registration } = draft;
  if (!mint || !onchain || !registration) throw new Error("The draft is not registered.");
  return {
    price: null,
    currency: "XTZ",
    editionType: mint.edition.type,
    editionsTotal: registration.cap,
    editionsRemaining: registration.cap,
    openUntil: registration.mintEnd,
    status: "coming-soon",
    marketplaceUrl: objktTokenUrl(onchain.tokenId),
    onchain,
  };
}
