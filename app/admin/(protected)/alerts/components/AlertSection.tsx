"use client";

import type { ReactNode } from "react";
import { BulkCheckbox } from "@/components/admin/bulk/BulkCheckbox";
import { CountBadge } from "@/components/admin/CountBadge";
import { alertCounts, countSeverity, totalOf, type AlertItem } from "@/lib/alerts";
import type { AlertAnswers } from "../lib/useAlertAnswer";
import { AlertListRow } from "./AlertListRow";

/** A group of alerts — the serious, those to look at, news, or the archive — like the Inquiries screen's lists: rows
 * that open in place, each chosen with its box, all of them with the box in the title row, and the group's unread ones
 * counted beside its title, as everywhere. */
export function AlertSection({
  title,
  alerts,
  action,
  expandedId,
  onToggle,
  isSelected,
  onSelect,
  onSelectAll,
  answers,
}: {
  title: string;
  alerts: AlertItem[];
  action?: ReactNode;
  expandedId: string;
  onToggle: (id: string) => void;
  isSelected: (id: string) => boolean;
  onSelect: (id: string) => void;
  onSelectAll: (ids: string[]) => void;
  answers: AlertAnswers;
}) {
  const ids = alerts.map((alert) => alert.id);
  const chosen = ids.filter(isSelected).length;
  const counts = alertCounts(alerts);
  const unread = totalOf(counts);
  return (
    <section className="overflow-hidden rounded-2xl border">
      <div className="flex min-h-10 flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-1.5">
        <BulkCheckbox
          checked={chosen === ids.length}
          indeterminate={chosen > 0 && chosen < ids.length}
          onChange={() => onSelectAll(ids)}
          label={`Select every alert in ${title}`}
        />
        <h2 className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">{title}</h2>
        {unread ? <CountBadge count={unread} severity={countSeverity(counts)} label={`${unread} unread`} /> : null}
        {action ? <div className="ml-auto">{action}</div> : null}
      </div>
      <ul>
        {alerts.map((alert) => (
          <AlertListRow
            key={alert.id}
            alert={alert}
            expanded={expandedId === alert.id}
            onToggle={() => onToggle(alert.id)}
            selected={isSelected(alert.id)}
            onSelect={() => onSelect(alert.id)}
            answers={answers}
          />
        ))}
      </ul>
    </section>
  );
}
