"use client";

import { AdminActionFeedback } from "@/components/admin/action-feedback/AdminActionFeedback";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { ConfirmDialog, useConfirmDialog } from "@/components/admin/choice-dialog/ConfirmDialog";
import { useAdminAction } from "@/hooks/useAdminAction";
import { CollectionSettingsForm } from "./components/CollectionSettingsForm";
import { ContractsPanel } from "./components/ContractsPanel";
import { UnfinishedMints } from "./components/UnfinishedMints";

/** The collection's settings, its three contracts as the chain holds them, and mints left unfinished. */
export function NftCollectionScreen() {
  const { feedback, setFeedback } = useAdminAction();
  const confirmation = useConfirmDialog(() => setFeedback(null));

  return (
    <main className="mx-auto max-w-5xl px-0 py-3 md:px-6 md:py-10">
      <AdminPageHeader title="Collections and contracts" />
      <AdminActionFeedback feedback={feedback} />
      <div className="mt-6 space-y-6">
        <CollectionSettingsForm setFeedback={setFeedback} />
        <UnfinishedMints setFeedback={setFeedback} ask={confirmation.ask} />
        <ContractsPanel setFeedback={setFeedback} ask={confirmation.ask} />
      </div>
      <ConfirmDialog dialog={confirmation.dialog} />
    </main>
  );
}
