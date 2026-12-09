"use client";

import { useReadAlertsAt } from "@/hooks/useReadAlertsAt";
import { AdminActionFeedback } from "@/components/admin/action-feedback/AdminActionFeedback";
import { BulkCheckbox } from "@/components/admin/bulk/BulkCheckbox";
import { BulkActionBar } from "@/components/admin/bulk/BulkActionBar";
import { useTestimonialActions } from "./lib/useTestimonialActions";
import { ReviewRow } from "./components/TestimonialList";
import { TestimonialInspectModal } from "./components/TestimonialInspectModal";
import { AdminSearchBox } from "@/components/admin/AdminSearchBox";
import { FilterPills } from "@/components/admin/FilterPills";
import { StickyToolbar } from "@/components/shared/StickyToolbar";
import { ConfirmDialog } from "@/components/admin/choice-dialog/ConfirmDialog";

const STATUS_PILLS = [
  { value: "all", label: "All" },
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "spam", label: "Suspected spam" },
] as const;

export default function TestimonialsAdminClient() {
  const {
    filtered,
    stats,
    searchText,
    setSearchText,
    clearSearch,
    status,
    setStatus,
    banner,
    active,
    setActive,
    updatingId,
    deletingId,
    actionBusy,
    selection,
    bulkBusy,
    setApproval,
    moveToPending,
    remove,
    bulkSetApproval,
    bulkNotSpam,
    bulkDelete,
    confirmDialog,
    asking,
  } = useTestimonialActions();
  // Opening a review's window reads its alert.
  useReadAlertsAt("/admin/testimonials", active?.id);

  return (
    <main className="mx-auto max-w-7xl px-0 pb-10 pt-3 md:px-6 md:pt-4">
      <div className="grid gap-6 lg:grid-cols-[1fr_420px] lg:items-start">
        <div>
          <h1 className="text-4xl font-semibold tracking-[-0.06em]">Testimonials</h1>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-2">
          {([
            { label: "Pending", value: stats.pending },
            { label: "Approved", value: stats.approved },
            { label: "Locations", value: stats.locations },
            { label: "With photos", value: stats.withPhotos },
          ] as const).map(({ label, value }) => (
            <div key={label} className="rounded-[1.4rem] border border-border/60 p-4">
              <div className="text-2xl font-semibold tracking-[-0.05em]">{value}</div>
              <div className="mt-1 text-xs uppercase tracking-[0.16em] text-muted-foreground">{label}</div>
            </div>
          ))}
        </div>
      </div>

      <AdminActionFeedback feedback={banner} />

      <section className="mt-6 rounded-[2rem] border border-border/50 p-5">
        <StickyToolbar surface="admin" className="[--sticky-bleed:1.25rem]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <FilterPills
              label="Review status"
              options={STATUS_PILLS}
              value={status}
              onChange={setStatus}
              disabled={actionBusy}
            />
            <AdminSearchBox
              value={searchText}
              onValueChange={setSearchText}
              onClear={clearSearch}
              placeholder="Search by name, email, review, location..."
              className="w-full sm:w-96"
            />
          </div>
        </StickyToolbar>

        {filtered.length > 0 && (
          <div className="mt-4 flex items-center gap-2.5 text-sm text-muted-foreground">
            <BulkCheckbox
              checked={selection.allSelected}
              indeterminate={selection.count > 0 && !selection.allSelected}
              onChange={selection.toggleAll}
              label="Select all reviews"
            />
            Select all
          </div>
        )}

        <div className="mt-4 space-y-3">
          {filtered.length === 0 ? (
            <div className="rounded-2xl border border-border/50 p-4 text-sm text-muted-foreground">
              No reviews match this view.
            </div>
          ) : (
            filtered.map((item) => (
              <div key={item.id} className="flex items-start gap-3">
                <BulkCheckbox
                  checked={selection.isSelected(item.id)}
                  onChange={() => selection.toggle(item.id)}
                  label={`Select ${item.name}`}
                  className="mt-4"
                />
                <div className="min-w-0 flex-1">
                  <ReviewRow
                    item={item}
                    updating={updatingId === item.id}
                    deleting={deletingId === item.id}
                    onInspect={setActive}
                    onSetApproval={(id, value) => void setApproval(id, value)}
                    onNotSpam={(id) => void moveToPending(id)}
                    onDelete={(id) => void remove(id)}
                  />
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      <BulkActionBar
        count={selection.count}
        busy={bulkBusy}
        onClear={selection.clear}
        actions={[
          ...(status === "spam"
            ? [{ label: "Not spam", onRun: bulkNotSpam }]
            : [
                { label: "Approve", onRun: () => bulkSetApproval(true) },
                { label: "Unapprove", onRun: () => bulkSetApproval(false) },
              ]),
          { label: "Delete", tone: "danger" as const, onRun: bulkDelete },
        ]}
      />

      {active ? (
        <TestimonialInspectModal
          item={active}
          updating={updatingId === active.id}
          deleting={deletingId === active.id}
          onSetApproval={(id, value) => void setApproval(id, value)}
          onNotSpam={(id) => void moveToPending(id)}
          onDelete={(id) => void remove(id)}
          onClose={() => { if (!actionBusy) setActive(null); }}
          closeOnEscape={!asking}
        />
      ) : null}

      <ConfirmDialog dialog={confirmDialog} />
    </main>
  );
}
