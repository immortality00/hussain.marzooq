"use client";

import type { AskConfirm, ConfirmQuestion } from "@/components/admin/choice-dialog/ConfirmDialog";
import { refreshMintedToken } from "@/lib/client/nft-admin-api";
import { declineOffersCall } from "@/lib/nft/contract-calls";
import { mutezToTez } from "@/lib/nft/mint-fields";
import {
  acceptCalls,
  amountText,
  OFFERS_PER_ANSWER,
  offersInWords,
  ownShare,
  planAccepts,
  totalText,
  type Acceptance,
  type ChosenOffer,
} from "@/lib/nft/offer-answers";
import { isExpired } from "@/lib/nft/offers";
import { shortWallet } from "@/lib/nft/tezos-contracts";
import { ADMIN_REQUEST_LIMIT, settleLimited } from "@/lib/settle-limited";
import { confirmOffersBelowMinimum } from "../../../media/lib/mint/wallet-checks";
import type { ChainAction } from "../useChainAction";

type Deps = {
  action: ChainAction;
  ask: AskConfirm;
  confirmIdentity: () => Promise<boolean>;
  showError: (text: string) => void;
  me: string | null;
  /** The offers contract's admin wallet; undefined until the contracts are read. */
  admin: string | undefined;
  minimumMutez: number | null;
};

function acceptQuestion(accepts: Acceptance[]): ConfirmQuestion {
  const one = accepts.length === 1 ? accepts[0]! : null;
  const share = ownShare(accepts);
  const wrapped = accepts.some((entry) => entry.offer.currency === "oXTZ");
  // A royalty in oXTZ waits in the payout contract until it is sent on; one in tez goes straight through.
  const royalty = share ? `the royalty, ${share.royalty}, goes to the payout ${wrapped ? "contract" : "wallet"}` : "";
  const received = share ? `You receive ${share.received}; ${royalty}${share.fee ? `, and objkt keeps ${share.fee}` : ""}.` : "";
  if (one) {
    const maker = shortWallet(one.offer.maker);
    return {
      heading: `Accept ${amountText(one.offer.amountMutez, one.offer.currency)} for ${one.way === "own" ? "your copy of " : ""}“${one.artwork.title}”?`,
      detail:
        one.way === "own"
          ? `${received} Your copy goes to ${maker}${one.artwork.commercial ? " with its commercial rights" : ""}.`
          : `The collection hands a copy to ${maker}, and the tez goes to the payout wallet.`,
      action: "Accept offer",
      variant: "solid",
    };
  }
  return {
    heading: `Accept ${accepts.length} offers for ${totalText(accepts.map(({ offer }) => ({ mutez: offer.amountMutez, currency: offer.currency })))} in all?`,
    detail: `${offersInWords(accepts)}. ${received ? `${received} ` : ""}One approval: if one can't go through, none does.`,
    action: `Accept ${accepts.length} offers`,
    variant: "solid",
  };
}

function declineQuestion(chosen: ChosenOffer[], allExpired: boolean): ConfirmQuestion {
  const verb = allExpired ? "Return" : "Decline";
  const one = chosen.length === 1 ? chosen[0]! : null;
  return one
    ? {
        heading: `${verb} ${mutezToTez(one.offer.amountMutez)} tez ${allExpired ? "to" : "from"} ${shortWallet(one.offer.maker)}?`,
        detail: "The tez goes back to the wallet that made the offer.",
        action: verb,
      }
    : {
        heading: `${verb} ${chosen.length} offers?`,
        detail: `${offersInWords(chosen)}. Each one's tez goes back to the wallet that made it.`,
        action: `${verb} ${chosen.length} offers`,
      };
}

/** Accepting and declining offers, one or several in one wallet approval; each artwork is then read again and the
 * offers' alerts are read. Both resolve true once the chain confirmed. `onStart`: the questions are answered. */
export function useOfferAnswers({ action, ask, confirmIdentity, showError, me, admin, minimumMutez }: Deps) {
  const follow = (chosen: ChosenOffer[]) => async (hash: string) => {
    const byItem = new Map<string, number[]>();
    for (const { artwork, offer } of chosen) {
      // Only his own contract's offers are named: one made on objkt has its number there, and its alert ends by itself.
      const answered = offer.on === "site" ? [offer.id] : [];
      if (artwork.mediaId) byItem.set(artwork.mediaId, [...(byItem.get(artwork.mediaId) ?? []), ...answered]);
    }
    const results = await settleLimited([...byItem], ADMIN_REQUEST_LIMIT, ([mediaId, offers]) => refreshMintedToken(mediaId, hash, offers));
    const failed = results.find((result) => result.status === "rejected");
    if (failed) throw failed.reason;
  };

  async function accept(chosen: ChosenOffer[], onStart?: () => void): Promise<boolean> {
    if (!admin) return false;
    const plan = planAccepts(chosen, me, admin, new Date());
    if (!plan.ok) {
      showError(`Not accepted: ${plan.error}`);
      return false;
    }
    const { accepts, signer } = plan;
    const question = acceptQuestion(accepts);
    const low = accepts.filter((entry) => entry.way === "held" && minimumMutez !== null && entry.offer.amountMutez < minimumMutez);
    if (low.length && minimumMutez !== null) {
      const lowest = Math.min(...low.map((entry) => entry.offer.amountMutez));
      const ok = await confirmOffersBelowMinimum(ask, confirmIdentity, { count: low.length, lowestMutez: lowest, minimumMutez }, question).catch(() => false);
      if (!ok) return false;
    }
    return action.run({
      question: low.length ? null : question,
      calls: () => acceptCalls(accepts, me ?? signer),
      signer,
      done: accepts.length === 1 ? `Offer accepted: a copy went to ${shortWallet(accepts[0]!.offer.maker)}.` : `${accepts.length} offers accepted.`,
      forArtwork: true,
      afterConfirmed: follow(chosen),
      onStart,
    });
  }

  async function decline(chosen: ChosenOffer[], onStart?: () => void): Promise<boolean> {
    if (!admin) return false;
    if (chosen.length > OFFERS_PER_ANSWER) {
      showError(`Not declined: decline up to ${OFFERS_PER_ANSWER} offers at a time.`);
      return false;
    }
    const allExpired = chosen.every(({ offer }) => isExpired(offer, new Date()));
    const past = allExpired ? "returned" : "declined";
    return action.run({
      question: declineQuestion(chosen, allExpired),
      calls: () => [declineOffersCall(chosen.map(({ offer }) => offer.id))],
      signer: admin,
      done: chosen.length === 1 ? `Offer ${past}. The tez went back to its maker.` : `${chosen.length} offers ${past}. The tez went back to their makers.`,
      forArtwork: true,
      afterConfirmed: follow(chosen),
      onStart,
    });
  }

  return { accept, decline };
}
