import { confirmMintDraft, type DraftCheck } from "@/lib/client/nft-admin-api";

const EVERY_MS = 3_000;
const GIVE_UP_MS = 4 * 60_000;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Asks the server until the registration is final on-chain, refused, or 4 minutes have passed.
 * A failed look (TzKT slow, a dropped request) is just another look later.
 */
export async function waitForRegistration(
  draftId: string,
  operationHash: string,
  onPending?: (check: DraftCheck) => void
): Promise<DraftCheck | { state: "timeout" }> {
  const deadline = Date.now() + GIVE_UP_MS;
  let hash: string | null = operationHash;
  while (Date.now() < deadline) {
    const check = await confirmMintDraft(draftId, hash).catch(() => null);
    hash = null;
    if (check && check.state !== "pending") return check;
    if (check) onPending?.(check);
    await pause(EVERY_MS);
  }
  return { state: "timeout" };
}
