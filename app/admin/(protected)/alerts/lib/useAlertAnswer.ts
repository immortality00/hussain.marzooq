"use client";

import { useCallback, useRef, useState } from "react";
import { bulkResultText } from "@/components/admin/bulk/bulk-result";
import { useConfirmIdentity } from "@/components/admin/security/useConfirmIdentity";
import { useAdminAction } from "@/hooks/useAdminAction";
import { ACTION_WORDS, BULK_VERBS, type AlertAction, type AlertItem, type BulkAlertAction } from "@/lib/alerts";
import {
  alertsOfError,
  answerAlert,
  answerAlerts,
  markAlertRead,
  markAlertsUnread,
  markAlertUnread,
  markAllNewsRead,
} from "@/lib/client/admin-alerts-api";
import { setAdminSlice } from "@/lib/client/admin-store";
import type { AdminAlerts } from "@/lib/alerts";

const keep = (alerts: AdminAlerts | null) => {
  if (alerts) setAdminSlice("alerts", alerts);
};

/**
 * The Alerts screen's changes. Every answer — to one alert or several at once — carries Face ID / Touch ID (or the
 * password) for the server to check, and lands in each alert's history; render `identityDialog` for the password.
 * Opening an alert marks it read, nothing more; Mark as unread takes that back.
 */
export function useAlertAnswer() {
  const { feedback, notify, run } = useAdminAction({ autoDismiss: true });
  const identity = useConfirmIdentity();
  const [busy, setBusy] = useState(false);
  const reading = useRef(new Set<string>());

  /** One answer; true once kept. */
  async function answer(alert: AlertItem, action: AlertAction, note: string): Promise<boolean> {
    let done = false as boolean;
    setBusy(true);
    await run(async () => {
      const proof = await identity.answer();
      if (!proof) return;
      try {
        keep(await answerAlert(alert.id, action, note, proof));
        done = true;
      } catch (error) {
        keep(alertsOfError(error));
        throw error;
      }
    });
    if (done) notify("ok", ACTION_WORDS[action].done);
    setBusy(false);
    return done;
  }

  /** The same answer to several, one Face ID for all; the ids that took it. */
  async function answerMany(ids: string[], action: BulkAlertAction, titleOf: (id: string) => string): Promise<string[]> {
    let result: Awaited<ReturnType<typeof answerAlerts>> | null = null;
    setBusy(true);
    await run(async () => {
      const proof = await identity.answer();
      if (!proof) return;
      try {
        result = await answerAlerts(ids, action, proof);
        keep(result.alerts);
      } catch (error) {
        keep(alertsOfError(error));
        throw error;
      }
    });
    setBusy(false);
    if (!result) return [];
    const { done, failed } = result as Awaited<ReturnType<typeof answerAlerts>>;
    notify(
      failed.length ? "err" : "ok",
      bulkResultText({ ok: done.length, failures: failed.map((item) => ({ id: item.id, message: item.error })) }, BULK_VERBS[action], titleOf)
    );
    return done;
  }

  // Marking an opened alert read happens by itself; when it fails the alert stays bold, and the message bar says why.
  // It is tried again the next time the alert is opened or the admin data comes in.
  const read = useCallback(
    async (alert: AlertItem) => {
      if (reading.current.has(alert.id)) return;
      reading.current.add(alert.id);
      try {
        keep(await markAlertRead(alert.id));
      } catch (error) {
        notify("err", `Not marked as read: ${error instanceof Error ? error.message : "no reason given"}`);
      } finally {
        reading.current.delete(alert.id);
      }
    },
    [notify]
  );

  /** An alert he read, unread again — no Face ID, like opening it. */
  async function unread(alert: AlertItem) {
    let done = false as boolean;
    setBusy(true);
    await run(async () => {
      try {
        keep(await markAlertUnread(alert.id));
        done = true;
      } catch (error) {
        keep(alertsOfError(error));
        throw error;
      }
    });
    if (done) notify("ok", "Marked as unread.");
    setBusy(false);
  }

  /** Several he chose, unread again — no Face ID; the ids that took it. */
  async function unreadMany(ids: string[], titleOf: (id: string) => string): Promise<string[]> {
    let result: Awaited<ReturnType<typeof markAlertsUnread>> | null = null;
    setBusy(true);
    await run(async () => {
      try {
        result = await markAlertsUnread(ids);
        keep(result.alerts);
      } catch (error) {
        keep(alertsOfError(error));
        throw error;
      }
    });
    setBusy(false);
    if (!result) return [];
    const { done, failed } = result as Awaited<ReturnType<typeof markAlertsUnread>>;
    notify(
      failed.length ? "err" : "ok",
      bulkResultText({ ok: done.length, failures: failed.map((item) => ({ id: item.id, message: item.error })) }, "marked as unread", titleOf)
    );
    return done;
  }

  async function readAll() {
    setBusy(true);
    keep((await run(markAllNewsRead, { successText: "News marked as read." })) ?? null);
    setBusy(false);
  }

  return { busy, feedback, answer, answerMany, read, unread, unreadMany, readAll, identityDialog: identity.dialog };
}

export type AlertAnswers = ReturnType<typeof useAlertAnswer>;
