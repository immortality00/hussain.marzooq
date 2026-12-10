"use client";

import { AdminLink } from "@/components/admin/AdminLink";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminToggle } from "@/components/admin/AdminToggle";
import { PlaceBadge } from "@/components/admin/alerts/place";
import { adminPageHref } from "@/lib/admin-links";
import { AdminActionFeedback } from "@/components/admin/action-feedback/AdminActionFeedback";
import { usePagesAdmin } from "./usePagesAdmin";
import { PAGE_ROWS, pageGroup, type PageRow, type PageGroup } from "./lib/rows";

const GROUPS: { key: PageGroup; label: string }[] = [
  { key: "main", label: "Main pages" },
  { key: "discipline", label: "Disciplines" },
  { key: "template", label: "Templates" },
];

export function PagesAdminClient() {
  const admin = usePagesAdmin();

  return (
    <div>
      <AdminPageHeader title="Pages" className="mb-8" />

      <div className="space-y-6 sm:space-y-8">
        {GROUPS.map((group) => {
          const rows = PAGE_ROWS.filter((row) => pageGroup(row) === group.key);
          if (rows.length === 0) return null;
          return (
            <section key={group.key}>
              <h2 className="mb-2 px-1 text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground sm:mb-3 sm:px-0">
                {group.label}
              </h2>
              {/* A phone lists a group's pages as rows of one card; wider screens, a card per page. */}
              <div className="divide-y overflow-hidden rounded-2xl border bg-(--glass-card) sm:grid sm:grid-cols-2 sm:gap-3 sm:divide-y-0 sm:overflow-visible sm:rounded-none sm:border-0 sm:bg-transparent lg:grid-cols-3">
                {rows.map((row) => (
                  <PageCard
                    key={row.key}
                    row={row}
                    isActive={admin.isActiveOf(row)}
                    toggling={admin.togglingSlug === row.settingsSlug}
                    onToggle={() => admin.toggleVisibility(row)}
                  />
                ))}
              </div>
            </section>
          );
        })}
      </div>

      <AdminActionFeedback feedback={admin.feedback} />
    </div>
  );
}

function PageCard({
  row,
  isActive,
  toggling,
  onToggle,
}: {
  row: PageRow;
  isActive: boolean;
  toggling: boolean;
  onToggle: () => void;
}) {
  const hasToggle = Boolean(row.settingsSlug);
  return (
    <div className="group relative flex min-h-13 items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-accent/40 sm:rounded-2xl sm:border sm:bg-(--glass-card) sm:p-4 sm:hover:border-foreground/20">
      <AdminLink
        href={adminPageHref(row.key)}
        aria-label={`Edit ${row.label}`}
        className="absolute inset-0 sm:rounded-2xl"
      />
      <span
        className={`flex items-center gap-2 text-sm font-medium leading-snug transition-colors ${
          hasToggle && !isActive ? "text-muted-foreground" : ""
        }`}
      >
        {row.label}
      </span>
      <span className="ml-auto flex items-center gap-3">
        <PlaceBadge page="/admin/pages" row={row.key} />
        {hasToggle && (
          <AdminToggle
            checked={isActive}
            onChange={onToggle}
            disabled={toggling}
            label={`Toggle ${row.label} visibility`}
            className="relative z-10"
          />
        )}
      </span>
    </div>
  );
}
