"use client";

import { useCallback } from "react";
import { PullToRefresh } from "@/components/shared/pull-refresh/PullToRefresh";
import { ConfirmDialog, useConfirmDialog } from "@/components/admin/choice-dialog/ConfirmDialog";
import { DISCARD } from "@/components/admin/choice-dialog/useDiscardChanges";
import { hasUnsavedEdits } from "@/lib/client/unsaved-edits";

const DISCARD_AND_RELOAD = { ...DISCARD, detail: "The page reloads without them." };

/** The admin's pull to refresh: the page reloads, and asks first when something typed is not saved yet. */
export function AdminPullToRefresh() {
  const { dialog, ask } = useConfirmDialog();
  const confirm = useCallback(async () => !hasUnsavedEdits() || ask(DISCARD_AND_RELOAD), [ask]);

  return (
    <>
      <PullToRefresh confirm={confirm} />
      <ConfirmDialog dialog={dialog} />
    </>
  );
}
