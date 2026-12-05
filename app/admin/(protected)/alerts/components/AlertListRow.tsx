"use client";

import { Archive, ArchiveRestore } from "lucide-react";
import { BulkCheckbox } from "@/components/admin/bulk/BulkCheckbox";
import { IconButton } from "@/components/admin/IconButton";
import { ALERT_ROW_GRID, AlertSummary } from "@/components/admin/alerts/AlertSummary";
import type { AlertItem } from "@/lib/alerts";
import { cn } from "@/lib/utils";
import type { AlertAnswers } from "../lib/useAlertAnswer";
import { AlertComments } from "./AlertComments";
import { AlertDetails } from "./AlertDetails";

/** One alert on the Alerts screen: chosen for an answer to several, opened in place, archived or restored from its row,
 * and with his notes under it while closed. */
export function AlertListRow({
  alert,
  expanded,
  onToggle,
  selected,
  onSelect,
  answers,
}: {
  alert: AlertItem;
  expanded: boolean;
  onToggle: () => void;
  selected: boolean;
  onSelect: () => void;
  answers: AlertAnswers;
}) {
  const closed = alert.state === "closed";
  return (
    <li data-list-row={alert.id} className="border-b last:border-b-0">
      <div className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-accent/20">
        <BulkCheckbox checked={selected} onChange={onSelect} label={`Select “${alert.title}”`} className="mt-0.5" />
        <button type="button" aria-expanded={expanded} onClick={onToggle} className={cn(ALERT_ROW_GRID, "min-w-0 flex-1 text-left")}>
          <AlertSummary alert={alert} />
        </button>
        <IconButton
          title={closed ? "Restore" : "Archive"}
          disabled={answers.busy}
          onClick={() => void answers.answer(alert, closed ? "restore" : "archive", "")}
        >
          {closed ? <ArchiveRestore className="size-4" aria-hidden="true" /> : <Archive className="size-4" aria-hidden="true" />}
        </IconButton>
      </div>
      {expanded ? <AlertDetails key={alert.id} alert={alert} answers={answers} onClose={onToggle} /> : <AlertComments alert={alert} />}
    </li>
  );
}
