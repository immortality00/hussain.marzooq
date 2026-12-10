"use client";

import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { AdminButton, adminButtonClasses } from "@/components/admin/AdminButton";
import { adminInputClasses } from "@/components/admin/admin-input";
import { alertTime } from "@/components/admin/alerts/alert-view";
import { useUnsavedEdits } from "@/hooks/useUnsavedEdits";
import { ACTION_WORDS, alertActions, NOTE_MAX, type AlertAction, type AlertItem, type AlertLink } from "@/lib/alerts";
import type { AlertAnswers } from "../lib/useAlertAnswer";
import { AlertHistory } from "./AlertHistory";

const STATUSES = [
  { action: "open", state: "open", label: "Open" },
  { action: "investigating", state: "investigating", label: "Looking into it" },
] as const;

function LinkButton({ link }: { link: AlertLink }) {
  if (!/^https?:\/\//.test(link.href)) {
    return (
      <AdminButton size="sm" href={link.href}>
        {link.label}
      </AdminButton>
    );
  }
  return (
    <a href={link.href} target="_blank" rel="noopener noreferrer" className={adminButtonClasses("default", "sm")}>
      {link.label}
      <ExternalLink className="size-3.5" aria-hidden="true" />
    </a>
  );
}

/**
 * An alert opened in its row: what was found and where to look, its status, his notes, marking it unread again or
 * archiving it, and its history. A note typed here goes with whichever answer he gives; every answer asks Face ID /
 * Touch ID (or the password).
 */
export function AlertDetails({ alert, answers, onClose }: { alert: AlertItem; answers: AlertAnswers; onClose: () => void }) {
  const [note, setNote] = useState("");
  useUnsavedEdits(note.trim().length > 0);
  const actions = alertActions(alert);
  const closed = alert.state === "closed";
  const hasStatus = !closed && alert.severity !== "news";
  const ends = actions.filter((action) => action === "archive" || action === "restore");

  async function send(action: AlertAction) {
    if (await answers.answer(alert, action, note)) setNote("");
  }

  // An opened alert is read, so it closes first; a note being typed would go with it, so it waits for that.
  function markUnread() {
    onClose();
    void answers.unread(alert);
  }

  return (
    <div className="px-4 pb-4 sm:pl-[4.75rem]">
      <div className="grid gap-4 hm-glass-card rounded-2xl border p-4 text-sm">
        <div className="space-y-1.5">
          {alert.lines.map((line, index) => (
            <p key={index} className="wrap-anywhere">
              {line}
            </p>
          ))}
          {alert.normalAt && !closed ? <p className="text-muted-foreground">Back to normal since {alertTime(alert.normalAt)}.</p> : null}
        </div>

        {alert.links.length ? (
          <div className="flex flex-wrap gap-2">
            {alert.links.map((link) => (
              <LinkButton key={link.href} link={link} />
            ))}
          </div>
        ) : null}

        {hasStatus ? (
          <div role="group" aria-label="Status">
            <div className="text-xs text-muted-foreground">Status</div>
            <div className="mt-2 flex flex-wrap gap-2">
              {STATUSES.map((status) => {
                const current = alert.state === status.state;
                return (
                  <button
                    key={status.action}
                    type="button"
                    aria-pressed={current}
                    disabled={answers.busy}
                    onClick={() => (current ? undefined : void send(status.action))}
                    className={adminButtonClasses("default", "sm", current ? "bg-accent" : "")}
                  >
                    {status.label}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        <div>
          <label htmlFor={`alert-note-${alert.id}`} className="text-xs text-muted-foreground">
            Notes
          </label>
          <textarea
            id={`alert-note-${alert.id}`}
            rows={3}
            maxLength={NOTE_MAX}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            disabled={answers.busy}
            className={adminInputClasses("md", "mt-2 resize-y")}
          />
          <div className="mt-2">
            <AdminButton size="sm" disabled={answers.busy || !note.trim()} onClick={() => void send("note")}>
              {ACTION_WORDS.note.button}
            </AdminButton>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 border-t pt-4">
          {closed ? null : (
            <AdminButton size="sm" disabled={answers.busy || Boolean(note.trim())} onClick={markUnread}>
              Mark as unread
            </AdminButton>
          )}
          {ends.map((action) => (
            <AdminButton key={action} size="sm" disabled={answers.busy} onClick={() => void send(action)}>
              {ACTION_WORDS[action].button}
            </AdminButton>
          ))}
        </div>

        <AlertHistory alert={alert} />
      </div>
    </div>
  );
}
