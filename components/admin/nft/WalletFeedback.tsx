"use client";

import { AdminActionFeedback, type AdminActionFeedbackState } from "@/components/admin/action-feedback/AdminActionFeedback";
import { adminButtonClasses } from "@/components/admin/AdminButton";
import { OpenWalletApp } from "@/components/shared/chain-progress/OpenWalletApp";

/** The message bar of an admin screen whose steps are signed in a wallet. On a phone, while a step waits in the wallet's
 * app, it holds the way there: the guardian signs on the iPhone, and the browser doesn't always switch by itself. */
export function WalletFeedback({ feedback }: { feedback: AdminActionFeedbackState }) {
  return <AdminActionFeedback feedback={feedback} action={<OpenWalletApp className={adminButtonClasses("solid", "sm", "shrink-0")} />} />;
}
