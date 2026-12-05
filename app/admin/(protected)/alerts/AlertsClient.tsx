"use client";

import { useEffect, useMemo, useState } from "react";
import { AdminActionFeedback } from "@/components/admin/action-feedback/AdminActionFeedback";
import { AdminButton } from "@/components/admin/AdminButton";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { BulkActionBar } from "@/components/admin/bulk/BulkActionBar";
import { CountBadge } from "@/components/admin/CountBadge";
import { useBulkSelection } from "@/components/admin/bulk/useBulkSelection";
import { FilterPills } from "@/components/admin/FilterPills";
import { useAddressValues } from "@/hooks/useAddressValues";
import { useAdminSlice } from "@/hooks/useAdminData";
import { ALERT_PARAMS } from "@/lib/admin-links";
import { alertCounts, countSeverity, isUnread, sortOpenAlerts, totalOf, type AlertSeverity, type BulkAlertAction } from "@/lib/alerts";
import { revealRow } from "@/lib/client/list-return";
import { AlertSection } from "./components/AlertSection";
import { useAlertAnswer } from "./lib/useAlertAnswer";

type Box = "open" | "archive";

const GROUPS: { severity: AlertSeverity; title: string }[] = [
  { severity: "serious", title: "Serious" },
  { severity: "warning", title: "Needs a look" },
  { severity: "news", title: "News" },
];

/**
 * The Alerts screen, like the Inquiries screen: open alerts by seriousness — serious, to look at, news — and the
 * archive, each row opening in place with his notes under it. Nothing is archived but by him. A push or an email opens
 * one (`?alert=<id>`): opened, in its box, brought into view, then the address lets it go.
 */
export default function AlertsClient() {
  const [alerts] = useAdminSlice("alerts");
  const [address, setAddress] = useAddressValues(ALERT_PARAMS);
  const answers = useAlertAnswer();
  const box: Box = address.box === "archive" ? "archive" : "open";
  const open = useMemo(() => sortOpenAlerts(alerts.open), [alerts.open]);
  const list = box === "open" ? open : alerts.archive;
  const selection = useBulkSelection(list.map((alert) => alert.id));

  const [expandedId, setExpandedId] = useState(address.alert);
  const [askedFor, setAskedFor] = useState(address.alert);
  if (address.alert !== askedFor) {
    setAskedFor(address.alert);
    if (address.alert) setExpandedId(address.alert);
  }

  const target = address.alert;
  const targetBox: Box | null = !target
    ? null
    : open.some((alert) => alert.id === target)
      ? "open"
      : alerts.archive.some((alert) => alert.id === target)
        ? "archive"
        : null;
  useEffect(() => {
    if (!target || !targetBox) return;
    if (targetBox !== box) setAddress({ box: targetBox === "archive" ? "archive" : "" });
    else if (revealRow(target)) setAddress({ alert: "" });
  }, [target, targetBox, box, setAddress]);

  const expanded = list.find((alert) => alert.id === expandedId) ?? null;
  const { read } = answers;
  useEffect(() => {
    if (expanded && isUnread(expanded)) void read(expanded);
  }, [expanded, read]);

  const titleOf = (id: string) => list.find((alert) => alert.id === id)?.title ?? "Alert";
  // The one rule: every number about alerts counts the unread ones — here as in the menu and on the dashboard.
  const counts = alertCounts(open);
  const unread = totalOf(counts);
  const unreadNews = counts.news;

  function selectAll(ids: string[]) {
    if (ids.every(selection.isSelected)) selection.deselect(ids);
    else ids.filter((id) => !selection.isSelected(id)).forEach(selection.toggle);
  }

  async function runBulk(action: BulkAlertAction) {
    const done = await answers.answerMany(selection.selectedIds, action, titleOf);
    if (done.length) selection.deselect(done);
  }

  // An opened alert is read, so one among them closes first.
  async function runUnread() {
    const ids = selection.selectedIds;
    if (ids.includes(expandedId)) setExpandedId("");
    const done = await answers.unreadMany(ids, titleOf);
    if (done.length) selection.deselect(done);
  }

  const sectionProps = {
    expandedId,
    onToggle: (id: string) => setExpandedId((current) => (current === id ? "" : id)),
    isSelected: selection.isSelected,
    onSelect: selection.toggle,
    onSelectAll: selectAll,
    answers,
  };

  return (
    <div className="space-y-4">
      <AdminPageHeader title="Alerts" />
      <FilterPills
        label="Alerts"
        value={box}
        onChange={(next) => setAddress({ box: next === "archive" ? "archive" : "" })}
        options={[
          {
            value: "open",
            label: "Open",
            badge: unread ? <CountBadge count={unread} severity={countSeverity(counts)} label={`${unread} unread`} /> : undefined,
          },
          { value: "archive", label: "Archive" },
        ]}
      />

      {box === "open" ? (
        open.length ? (
          GROUPS.map(({ severity, title }) => {
            const group = open.filter((alert) => alert.severity === severity);
            if (!group.length) return null;
            const action =
              severity === "news" && unreadNews ? (
                <AdminButton size="xs" variant="ghost" onClick={() => void answers.readAll()} disabled={answers.busy}>
                  Mark all read
                </AdminButton>
              ) : null;
            return <AlertSection key={severity} title={title} alerts={group} action={action} {...sectionProps} />;
          })
        ) : (
          <p className="rounded-2xl border px-5 py-4 text-sm text-muted-foreground">No open alerts.</p>
        )
      ) : alerts.archive.length ? (
        <AlertSection title="Archive" alerts={alerts.archive} {...sectionProps} />
      ) : (
        <p className="rounded-2xl border px-5 py-4 text-sm text-muted-foreground">Nothing archived yet.</p>
      )}

      <BulkActionBar
        count={selection.count}
        busy={answers.busy}
        onClear={selection.clear}
        actions={
          box === "open"
            ? [
                { label: "Mark as unread", onRun: runUnread },
                { label: "Archive", onRun: () => runBulk("archive") },
              ]
            : [{ label: "Restore", onRun: () => runBulk("restore") }]
        }
      />
      {answers.identityDialog}
      <AdminActionFeedback feedback={answers.feedback} />
    </div>
  );
}
