"use client";

import { useState } from "react";
import { AdminButton } from "@/components/admin/AdminButton";
import { addressChecksumError } from "@/lib/client/tezos-address";
import { walletPublicKey } from "@/lib/client/tezos-wallet";
import { ROLE_TITLE, roleAsk, roleLines, roleStepLabel } from "../lib/change-lines";
import { roleCalls } from "../lib/step-calls";
import { changePending } from "../lib/open-changes";
import { candidateError, roleSteps, voterOf, type RoleStep, type RoleView } from "../lib/wallet-changes";
import { AddressForm } from "./AddressForm";
import { ChainAddress, ChainBalance, ChainLines, ChainRow } from "./ChainRow";
import type { ChainAction } from "./useChainAction";

type Props = { view: RoleView; me: string | null; now: number; action: ChainAction; balance?: number };

/** One wallet role on one line: who holds it and what it holds; below, the change under way (red while it can still
 * pass) and the steps the connected wallet can take. An alert about the role opens this row (`?focus=<role>`). */
export function RoleRow({ view, me, now, action, balance }: Props) {
  const [choosing, setChoosing] = useState(false);
  const voter = voterOf(view, me);
  const steps = roleSteps(view, me, now);
  const lines = view.split
    ? view.split.flatMap(({ name, holder, state }) => [
        `${name} contract: held by ${holder}.`,
        ...roleLines(state, view.role, voter, now).map((line) => `${name} contract: ${line}`),
      ])
    : roleLines(view.state, view.role, voter, now);
  const pending = Boolean(view.split) || changePending(view.state);

  function take(step: RoleStep, typed = "") {
    const candidate = step.kind === "agree" ? step.candidate : typed;
    // A typed address the other wallet already voted for approves the change at once.
    const agrees =
      step.kind === "change" &&
      view.state.kind === "voting" &&
      view.state.votes.some((vote) => vote.by !== voter && vote.candidate === candidate);
    const shown: RoleStep = agrees ? { kind: "agree", candidate } : step;
    const { question, done } = roleAsk(view, shown, candidate, me ?? "");
    return action.run({
      question,
      calls: async () => roleCalls(view.role, shown, candidate, shown.kind === "accept" && view.role === "payout" ? await walletPublicKey() : null),
      done,
    });
  }

  return (
    <ChainRow title={ROLE_TITLE[view.role]} focusId={view.role} aside={<ChainBalance mutez={balance} />}>
      <ChainAddress value={view.holder} />
      <ChainLines lines={lines} attention={pending} />
      {steps.length && !choosing ? (
        <div className="flex flex-wrap gap-2">
          {steps.map((step) => (
            <AdminButton
              key={step.kind}
              size="sm"
              variant={step.kind === "agree" || step.kind === "accept" ? "solid" : "default"}
              disabled={action.busy}
              onClick={() => (step.kind === "change" ? setChoosing(true) : void take(step))}
            >
              {roleStepLabel(step, view.role, view.state.kind === "idle")}
            </AdminButton>
          ))}
        </div>
      ) : null}
      {choosing ? (
        <AddressForm
          label={`New ${ROLE_TITLE[view.role].toLowerCase()}`}
          placeholder="tz1…"
          submitLabel="Vote for this wallet"
          busy={action.busy}
          check={async (address) => candidateError(view, address) ?? (await addressChecksumError(address, "wallet"))}
          onSubmit={async (address) => {
            const done = await take({ kind: "change" }, address);
            if (done) setChoosing(false);
            return done;
          }}
          onCancel={() => setChoosing(false)}
        />
      ) : null}
    </ChainRow>
  );
}
