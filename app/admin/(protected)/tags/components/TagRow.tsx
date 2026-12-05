"use client";

import { useSortableRow } from "@/components/admin/sortable/SortableList";
import { BulkCheckbox } from "@/components/admin/bulk/BulkCheckbox";
import { adminButtonClasses } from "@/components/admin/AdminButton";
import type { Tag, TagPatch } from "../lib/types";
import { adminCheckboxClasses, adminInputClasses } from "@/components/admin/admin-input";
import { HoverLabel } from "@/components/admin/HoverLabel";

export default function TagRow({
  tag,
  selected,
  onToggleSelect,
  onEdit,
  onToggle,
  onDelete,
}: {
  tag: Tag;
  selected: boolean;
  onToggleSelect: () => void;
  onEdit: (id: string, patch: TagPatch) => Promise<boolean>;
  onToggle: (id: string, value: boolean) => void;
  onDelete: (tag: Tag) => void;
}) {
  const { setNodeRef, style, handleProps } = useSortableRow(tag.id);

  async function save(input: HTMLInputElement, field: "label" | "slug" | "description", required: boolean) {
    const value = input.value.trim();
    if ((required && !value) || value === tag[field]) return;
    if (!(await onEdit(tag.id, { [field]: value }))) input.value = tag[field];
  }

  return (
    <div ref={setNodeRef} style={style} className="border-b p-4">
      <div className="flex items-start gap-3">
        <BulkCheckbox
          checked={selected}
          onChange={onToggleSelect}
          label={`Select ${tag.label}`}
          className="mt-1"
        />
        <HoverLabel label="Drag to reorder" side="right" className="mt-1 shrink-0">
          <button
            type="button"
            {...handleProps}
            aria-label="Drag to reorder"
            className="cursor-grab rounded-lg border px-2 py-1 text-xs opacity-80 hover:opacity-100"
          >
            ⠿
          </button>
        </HoverLabel>

        <div className="min-w-0 flex-1 space-y-3">
          {/* Keyed on the stored value so a rename saved elsewhere replaces what the box
              shows; the prefix keeps the keys apart when the label and the slug match. */}
          <div className="grid gap-2 sm:grid-cols-2">
            <input
              key={`label:${tag.label}`}
              defaultValue={tag.label}
              className={adminInputClasses("sm")}
              onBlur={(e) => void save(e.currentTarget, "label", true)}
              placeholder="Label"
            />
            <input
              key={`slug:${tag.slug}`}
              defaultValue={tag.slug}
              className={adminInputClasses("sm", "font-mono")}
              onBlur={(e) => void save(e.currentTarget, "slug", true)}
              placeholder="slug"
            />
          </div>

          <input
            key={`description:${tag.description}`}
            defaultValue={tag.description}
            className={adminInputClasses("sm")}
            onBlur={(e) => void save(e.currentTarget, "description", false)}
            placeholder="Description (optional)"
          />
        </div>

        <div className="flex shrink-0 flex-col items-end gap-2">
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" className={adminCheckboxClasses()} checked={tag.isActive} onChange={(e) => onToggle(tag.id, e.target.checked)} />
            <span className="text-muted-foreground">{tag.isActive ? "Active" : "Hidden"}</span>
          </label>

          <span className="rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground">
            {tag.mediaCount} media
          </span>

          <button
            type="button"
            className={adminButtonClasses("danger", "xs")}
            onClick={() => onDelete(tag)}
            title={tag.mediaCount > 0 ? "Delete (will ask to detach from media)" : "Delete tag"}
          >
            Delete
          </button>
        </div>
      </div>
    </div>
  );
}
