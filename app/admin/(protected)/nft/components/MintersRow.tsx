"use client";

import { useState } from "react";
import { AdminButton } from "@/components/admin/AdminButton";
import { addressChecksumError } from "@/lib/client/tezos-address";
import { TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import type { ContractsState } from "@/lib/server/nft-contracts-state";
import { minterAsk, minterLines, minterStepLabel } from "../lib/change-lines";
import { minterCalls } from "../lib/step-calls";
import { minterChanges, minterError, minterSteps, voterOf, type MinterStep } from "../lib/wallet-changes";
import { AddressForm } from "./AddressForm";
import { ChainAddress, ChainLines, ChainRow } from "./ChainRow";
import type { ChainAction } from "./useChainAction";

type Props = { contracts: ContractsState; me: string | null; now: number; action: ChainAction };
type Step = MinterStep | { kind: "change" } | { kind: "remove" };

/** The site's own two by name; any other shows its address alone. */
const MINTER_NAMES: Record<string, string> = { [TEZOS_CONTRACTS.sale]: "Sale contract", [TEZOS_CONTRACTS.offers]: "Offers contract" };

/** The contracts allowed to sell his art (the Collection contract calls them minters; none can mint an artwork): removed
 * at once by either wallet, added by vote. A vote under way is red. */
export function MintersRow({ contracts, me, now, action }: Props) {
  const [adding, setAdding] = useState(false);
  const { collection } = contracts;
  const voter = voterOf({ admin: collection.administrator, guardian: collection.guardian }, me);
  const changes = minterChanges(contracts, now);

  function take(step: Step, minter: string) {
    // A typed contract the other wallet already voted for is added at once.
    const agrees =
      step.kind === "change" &&
      changes.some((change) => change.minter === minter && change.votes.some((vote) => vote.by !== voter && vote.candidate));
    const shown: Step = agrees ? { kind: "agree", candidate: minter } : step;
    const { question, done } = minterAsk(shown, minter);
    return action.run({ question, calls: () => minterCalls(shown, minter), done });
  }

  return (
    <ChainRow title="Sellers" focusId="minters">
      {collection.minters.length ? (
        <ul className="space-y-1">
          {collection.minters.map((minter) => (
            <li key={minter} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="min-w-0 flex-1">
                <ChainAddress value={minter} label={MINTER_NAMES[minter]} />
              </span>
              {voter ? (
                <AdminButton size="xs" variant="danger" disabled={action.busy} onClick={() => void take({ kind: "remove" }, minter)}>
                  Remove
                </AdminButton>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm">None</p>
      )}
      {changes.map((change) => {
        const steps = minterSteps(change, voter, now);
        return (
          <div key={change.minter} className="space-y-2">
            <ChainAddress value={change.minter} label={MINTER_NAMES[change.minter]} />
            <ChainLines lines={minterLines(change, voter, now)} attention={change.votes.some((vote) => vote.candidate !== null)} />
            {steps.length ? (
              <div className="flex flex-wrap gap-2">
                {steps.map((step) => (
                  <AdminButton
                    key={step.kind}
                    size="sm"
                    variant={step.kind === "agree" || step.kind === "confirm" ? "solid" : "default"}
                    disabled={action.busy}
                    onClick={() => void take(step, change.minter)}
                  >
                    {minterStepLabel(step)}
                  </AdminButton>
                ))}
              </div>
            ) : null}
          </div>
        );
      })}
      {voter && !adding ? (
        <AdminButton size="xs" disabled={action.busy} onClick={() => setAdding(true)}>
          Add a seller
        </AdminButton>
      ) : null}
      {adding ? (
        <AddressForm
          label="New seller"
          placeholder="KT1…"
          submitLabel="Vote for this contract"
          busy={action.busy}
          check={async (address) => minterError(contracts, address) ?? (await addressChecksumError(address, "contract"))}
          onSubmit={async (address) => {
            const done = await take({ kind: "change" }, address);
            if (done) setAdding(false);
            return done;
          }}
          onCancel={() => setAdding(false)}
        />
      ) : null}
    </ChainRow>
  );
}
