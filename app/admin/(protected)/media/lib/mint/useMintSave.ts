import { useState } from "react";
import type { AdminActionFeedbackState } from "@/components/admin/action-feedback/AdminActionFeedback";
import type { AskConfirm } from "@/components/admin/choice-dialog/ConfirmDialog";
import { useAdminSlice } from "@/hooks/useAdminData";
import { finishMintDraft } from "@/lib/client/nft-admin-api";
import { commercialPriceCall, setSaleCall, type ContractCall } from "@/lib/nft/contract-calls";
import { FREE_MUTEZ, mutezToTez } from "@/lib/nft/mint-fields";
import { newProgressSeed } from "@/lib/nft/progress-lines";
import { mediaFieldsPayload } from "../editor-actions";
import type { useMediaEditorState } from "../editor-state";
import type { SavedMedia } from "../media-store";
import { planMint, type MintPlan } from "./mint-plan";
import { MINT_STEP_TEXT, type MintStep } from "./mint-steps";
import { runMint, type MintDetail } from "./run-mint";
import { runTokenAction } from "./token-action";
import { adminWallet, confirmBelowMinimum } from "./wallet-checks";

type Editor = ReturnType<typeof useMediaEditorState>;

type Deps = {
  editor: Editor;
  setBanner: (feedback: AdminActionFeedbackState) => void;
  keepSaved: (saved: SavedMedia, created: boolean) => void;
  ask: AskConfirm;
  confirmIdentity: () => Promise<boolean>;
  onMinted: () => void;
};

const info = (text: string): AdminActionFeedbackState => ({ type: "info", text, persist: true });

/** A mint under way, for its window (MintProgressWindow): the artwork, where it stands, and the seed that
 * orders its rotating lines. Null once it has finished, either way — the message bar says how. */
export type MintProgress = {
  title: string;
  file: File;
  listed: boolean;
  step: MintStep;
  detail: MintDetail | null;
  seed: number;
};

/** Save, for a new artwork minted on hussain.art: the whole mint, a message per step. */
export function useMintSave({ editor, setBanner, keepSaved, ask, confirmIdentity, onMinted }: Deps) {
  const { mint } = editor;
  const [progress, setProgress] = useState<MintProgress | null>(null);
  const [details] = useAdminSlice("photoDetails");
  const toStep = (step: MintStep) => setProgress((current) => current && { ...current, step, detail: null });
  const toDetail = (detail: MintDetail) => setProgress((current) => current && { ...current, detail });

  async function finishRegistered(draftId: string) {
    setBanner(info(MINT_STEP_TEXT.saving));
    try {
      const saved = await finishMintDraft(draftId);
      keepSaved(saved, saved.created);
      setBanner({ type: "ok", text: `Saved. ${saved.item.title} is minted.`, drawn: true });
      onMinted();
    } catch (error) {
      setBanner({ type: "err", text: `Minted, but not saved — ${error instanceof Error ? error.message : "no reason given"} Save again to finish.` });
    }
  }

  async function confirmPlan(plan: MintPlan): Promise<boolean> {
    if (mint.free) {
      const ok = await ask({
        heading: `Mint “${editor.title.trim()}” as free?`,
        detail: "Its floor stays at 1 mutez forever: it can always be collected for free.",
        action: "Mint as free",
        variant: "warning",
      });
      if (!ok) return false;
    }
    const minimum = mint.settings.minimumPriceMutez;
    if (plan.belowMinimum && plan.listing && minimum !== null) {
      return confirmBelowMinimum(ask, confirmIdentity, plan.listing.priceMutez, minimum);
    }
    return true;
  }

  async function listMinted(saved: SavedMedia, tokenId: number, plan: MintPlan, along: string | null) {
    const calls: ContractCall[] = [];
    if (plan.listing) calls.push(setSaleCall(tokenId, plan.listing));
    if (plan.commercialPriceMutez !== null) calls.push(commercialPriceCall(tokenId, plan.commercialPriceMutez));
    const minted = `“${saved.item.title}” is minted on ${mint.networkLabel}.`;
    const all = (...parts: (string | null)[]) => parts.filter(Boolean).join(" ");
    if (!calls.length) return setBanner({ type: "ok", text: all(minted, along), drawn: true });

    toStep("listing");
    const listed = await runTokenAction(saved.item.id, calls, {
      onAsking: (extra) => {
        if (extra) toDetail({ kind: "along", text: extra.asking });
      },
      onSent: () => toStep("listingChain"),
    });
    setProgress(null);
    if (!listed.ok) return setBanner({ type: "err", text: all(minted, along, `${listed.unseen ? "The listing" : "Not listed"}: ${listed.error}`) });
    keepSaved(listed.refreshed, false);
    const price = plan.listing && (plan.listing.priceMutez === FREE_MUTEZ && mint.free ? "Listed for free." : `Listed at ${mutezToTez(plan.listing.priceMutez)} tez.`);
    setBanner({ type: "ok", text: all(minted, price, along, listed.along), drawn: true });
  }

  async function mintSave() {
    if (mint.registeredDraftId) return finishRegistered(mint.registeredDraftId);

    const planned = planMint(
      {
        file: mint.file,
        editionType: editor.nftEditionType,
        total: editor.nftEditionsTotal,
        until: editor.nftOpenUntil,
        free: mint.free,
        price: editor.nftPrice,
        maxPerWallet: mint.maxPerWallet,
        commercial: mint.commercial,
        commercialPrice: mint.commercialPrice,
      },
      mint.settings,
      new Date()
    );
    if (!planned.ok) return setBanner({ type: "err", text: planned.error });
    const { plan } = planned;

    let media: Record<string, unknown>;
    try {
      media = mediaFieldsPayload({ ...editor, tags: editor.tags, appearances: editor.appearances });
    } catch (error) {
      return setBanner({ type: "err", text: error instanceof Error ? error.message : "Check the details." });
    }

    setBanner(info("Checking your wallet…"));
    // The registration goes to the collection, its royalty for offers to the offers contract, in the same approval.
    const wallet = await adminWallet(["collection", "offers"]).catch((error: unknown) => ({ ok: false as const, error: String(error instanceof Error ? error.message : error) }));
    if (!wallet.ok) return setBanner(wallet.error ? { type: "err", text: wallet.error } : null);
    setBanner(null);
    if (!(await confirmPlan(plan).catch((error: unknown) => {
      setBanner({ type: "err", text: error instanceof Error ? error.message : "Not confirmed." });
      return false;
    }))) return;

    setProgress({
      title: editor.title.trim(),
      file: plan.file,
      listed: Boolean(plan.listing) || plan.commercialPriceMutez !== null,
      step: "files",
      detail: null,
      seed: newProgressSeed(),
    });
    const outcome = await runMint(
      { file: plan.file, page: mint.page, details, media, edition: plan.edition, choices: { royalty: mint.royalty, showPeople: mint.showPeople, free: mint.free, commercial: mint.commercial } },
      toStep,
      toDetail
    );
    if (!outcome.ok) {
      setProgress(null);
      if (outcome.registeredDraftId) mint.setRegisteredDraftId(outcome.registeredDraftId);
      return setBanner({ type: "err", text: outcome.error });
    }
    keepSaved(outcome.saved, true);
    await listMinted(outcome.saved, outcome.tokenId, plan, [outcome.left, outcome.along].filter(Boolean).join(" ") || null);
    setProgress(null);
    onMinted();
  }

  return { mintSave, progress };
}
