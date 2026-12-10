"use client";

import { SortableList } from "@/components/admin/sortable/SortableList";
import { useBulkSelection } from "@/components/admin/bulk/useBulkSelection";
import { BulkCheckbox } from "@/components/admin/bulk/BulkCheckbox";
import { BulkActionBar } from "@/components/admin/bulk/BulkActionBar";

import SortableServiceItem from "./components/SortableServiceItem";
import ServiceForm from "./components/ServiceForm";
import ServiceSimpleSection from "./components/ServiceSimpleSection";
import { AdminActionFeedback } from "@/components/admin/action-feedback/AdminActionFeedback";
import ServicesToolbar from "./components/ServicesToolbar";
import { useServicesAdmin } from "@/hooks/useServicesAdmin";
import { RecordChangedDialog } from "@/components/admin/record-changed/RecordChangedDialog";
import { ConfirmDialog } from "@/components/admin/choice-dialog/ConfirmDialog";
import { useLayoutEffect, useRef } from "react";

export default function AdminServicesClient() {
  const {
    editing,
    setEditing,
    creating,
    setCreating,
    busy,
    banner,
    active,
    inactive,
    archived,
    categories,
    onReorder,
    handleSaveOrder,
    handleSyncInquiryCounts,
    handleArchive,
    handleRestore,
    handleDeleteForever,
    handleToggleActive,
    handleCreateSave,
    handleEditSave,
    bulkSetActive,
    bulkArchive,
    bulkRestore,
    bulkDeleteForever,
    changedDialog,
    confirmDialog,
  } = useServicesAdmin();

  const formOpen = creating || editing !== null;
  const listScroll = useRef(0);
  const shownForm = useRef(formOpen);

  // The form opens at the top of the page; leaving it puts the list back where it was.
  useLayoutEffect(() => {
    if (shownForm.current === formOpen) return;
    shownForm.current = formOpen;
    window.scrollTo(0, formOpen ? 0 : listScroll.current);
  }, [formOpen]);

  function openForm(open: () => void) {
    if (busy) return;
    if (!formOpen) listScroll.current = window.scrollY;
    open();
  }

  function closeForm() {
    setCreating(false);
    setEditing(null);
  }

  const activeSel = useBulkSelection(active.map((s) => s.id));
  const inactiveSel = useBulkSelection(inactive.map((s) => s.id));
  const archivedSel = useBulkSelection(archived.map((s) => s.id));

  // Clears the selection once the action ran; a cancelled question keeps it.
  async function runAndClear(fn: () => Promise<boolean>, clear: () => void) {
    if (await fn()) clear();
  }

  if (formOpen) {
    return (
      <main>
        <AdminActionFeedback feedback={banner} />
        <ServiceForm
          key={editing ? `${editing.id}:${editing.updatedAt}` : "new"}
          initial={editing}
          categories={categories}
          busy={busy}
          onClose={closeForm}
          onSave={(patch) => (editing ? handleEditSave(patch) : handleCreateSave(patch))}
        />
        <RecordChangedDialog dialog={changedDialog} />
      </main>
    );
  }

  return (
    <main>
      <AdminActionFeedback feedback={banner} />

      <ServicesToolbar
        busy={busy}
        onSyncInquiryCounts={handleSyncInquiryCounts}
        onCreate={() => openForm(() => setCreating(true))}
        onSaveOrder={handleSaveOrder}
      />

      <div className="mt-6 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Active</h2>
        {active.length > 0 && (
          <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
            <BulkCheckbox
              checked={activeSel.allSelected}
              indeterminate={activeSel.count > 0 && !activeSel.allSelected}
              onChange={activeSel.toggleAll}
              label="Select all active services"
            />
            Select all
          </div>
        )}
      </div>
      <SortableList ids={active.map((s) => s.id)} onReorder={onReorder} className="mt-3 space-y-3">
        {active.map((s, i) => (
          <SortableServiceItem
            key={s.id}
            service={s}
            index={i}
            selected={activeSel.isSelected(s.id)}
            onToggleSelect={() => activeSel.toggle(s.id)}
            onEdit={(x) => openForm(() => setEditing(x))}
            onToggleActive={(x) => void handleToggleActive(x)}
            onArchive={(x) => void handleArchive(x)}
          />
        ))}
      </SortableList>
      <BulkActionBar
        count={activeSel.count}
        busy={busy}
        onClear={activeSel.clear}
        actions={[
          { label: "Deactivate", onRun: () => runAndClear(() => bulkSetActive(activeSel.selectedIds, false), activeSel.clear) },
          { label: "Archive", tone: "danger", onRun: () => runAndClear(() => bulkArchive(activeSel.selectedIds), activeSel.clear) },
        ]}
      />

      <ServiceSimpleSection
        title="Inactive"
        services={inactive}
        busy={busy}
        primaryActionLabel="Activate"
        onPrimaryAction={handleToggleActive}
        onEdit={(service) => openForm(() => setEditing(service))}
        onSecondaryAction={handleArchive}
        secondaryActionLabel="Archive"
        secondaryDanger={true}
        isSelected={inactiveSel.isSelected}
        onToggleSelect={inactiveSel.toggle}
        selectAll={{
          checked: inactiveSel.allSelected,
          indeterminate: inactiveSel.count > 0 && !inactiveSel.allSelected,
          onChange: inactiveSel.toggleAll,
        }}
      />
      <BulkActionBar
        count={inactiveSel.count}
        busy={busy}
        onClear={inactiveSel.clear}
        actions={[
          { label: "Activate", onRun: () => runAndClear(() => bulkSetActive(inactiveSel.selectedIds, true), inactiveSel.clear) },
          { label: "Archive", tone: "danger", onRun: () => runAndClear(() => bulkArchive(inactiveSel.selectedIds), inactiveSel.clear) },
        ]}
      />

      <ServiceSimpleSection
        title="Archived"
        services={archived}
        busy={busy}
        primaryActionLabel="Restore"
        onPrimaryAction={handleRestore}
        onEdit={(service) => openForm(() => setEditing(service))}
        onSecondaryAction={handleDeleteForever}
        secondaryActionLabel="Delete forever"
        secondaryDanger={true}
        disableSecondaryWhen={(service) => service.inquiriesCount > 0}
        isSelected={archivedSel.isSelected}
        onToggleSelect={archivedSel.toggle}
        selectAll={{
          checked: archivedSel.allSelected,
          indeterminate: archivedSel.count > 0 && !archivedSel.allSelected,
          onChange: archivedSel.toggleAll,
        }}
      />
      <BulkActionBar
        count={archivedSel.count}
        busy={busy}
        onClear={archivedSel.clear}
        actions={[
          { label: "Restore", onRun: () => runAndClear(() => bulkRestore(archivedSel.selectedIds), archivedSel.clear) },
          { label: "Delete forever", tone: "danger", onRun: () => runAndClear(() => bulkDeleteForever(archivedSel.selectedIds), archivedSel.clear) },
        ]}
      />

      <RecordChangedDialog dialog={changedDialog} />
      <ConfirmDialog dialog={confirmDialog} />
    </main>
  );
}
