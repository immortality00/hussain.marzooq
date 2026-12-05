"use client";

import { AdminActionFeedback } from "@/components/admin/action-feedback/AdminActionFeedback";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { ConfirmDialog, useConfirmDialog } from "@/components/admin/choice-dialog/ConfirmDialog";
import { CountBadge } from "@/components/admin/CountBadge";
import { FilterPills } from "@/components/admin/FilterPills";
import { useAddressValues } from "@/hooks/useAddressValues";
import { useAdminAction } from "@/hooks/useAdminAction";
import { useAdminPreview } from "@/hooks/useAdminData";
import { NFT_CHAINS, NFT_PARAMS, type NftChainKey } from "@/lib/admin-links";
import { navBadges } from "@/lib/client/nav-badges";
import { NETWORK_LABEL, TEZOS_CONTRACTS } from "@/lib/nft/tezos-contracts";
import { TezosChain } from "./components/TezosChain";

// One tab per blockchain the collection lives on (`?chain=`), sharing the first row with that chain's wallet; the
// chain's sections follow in the order they're needed: the collection's wallets, its contracts, its settings,
// unfinished mints. Solana and Ethereum get their own tab when their contracts exist. A tab carries the menu's badge for
// what waits on its chain, so the count can be followed down to its section and row.
const CHAIN_OPTIONS: { value: NftChainKey; label: string }[] = [
  { value: "tezos", label: `Tezos · ${NETWORK_LABEL[TEZOS_CONTRACTS.network]}` },
];

const chainOf = (value: string): NftChainKey => (NFT_CHAINS as readonly string[]).includes(value) ? (value as NftChainKey) : "tezos";

export function NftCollectionScreen() {
  const { feedback, setFeedback } = useAdminAction();
  const confirmation = useConfirmDialog(() => setFeedback(null));
  const [address, setAddress] = useAddressValues(NFT_PARAMS);
  const chain = chainOf(address.chain);
  const preview = useAdminPreview();
  const waiting = preview ? navBadges(preview)["/admin/nft"] : undefined;
  const options = CHAIN_OPTIONS.map((option) =>
    option.value === "tezos" && waiting ? { ...option, badge: <CountBadge {...waiting} /> } : option
  );

  return (
    <main className="mx-auto max-w-5xl px-0 py-3 md:px-6 md:py-10">
      <AdminPageHeader title="Collections and contracts" />
      <AdminActionFeedback feedback={feedback} />
      <div className="mt-4">
        {chain === "tezos" ? (
          <TezosChain
            tabs={<FilterPills label="Blockchain" options={options} value={chain} onChange={(next) => setAddress({ chain: next, focus: "" })} />}
            focus={address.focus}
            setFeedback={setFeedback}
            ask={confirmation.ask}
          />
        ) : null}
      </div>
      <ConfirmDialog dialog={confirmation.dialog} />
    </main>
  );
}
