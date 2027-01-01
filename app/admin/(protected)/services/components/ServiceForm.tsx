"use client";

import Image from "next/image";
import { useMemo, useState } from "react";
import { CLOUDINARY_SERVICES_FOLDER } from "@/lib/cloudinary-folders";
import { adminButtonClasses } from "@/components/admin/AdminButton";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { BackToList } from "@/components/admin/BackToList";
import { ConfirmDialog } from "@/components/admin/choice-dialog/ConfirmDialog";
import { useConfirmDiscard } from "@/components/admin/choice-dialog/useDiscardChanges";
import { CloudinaryUploadButton } from "@/components/shared/upload/CloudinaryUploadButton";
import { useLatest } from "@/hooks/useLatest";
import { usePhotoForSite } from "@/hooks/usePhotoForSite";
import { cleanupUploadedAsset } from "@/lib/client/cleanup-uploaded-asset";
import type { Service, ServiceCategory } from "../lib/types";
import { draftChanged, serviceDraftOf, type ServiceDraft } from "../lib/service-draft";
import { adminCheckboxClasses, adminInputClasses } from "@/components/admin/admin-input";
import { WorkPageSelect } from "./WorkPageSelect";

/** A service's form, shown in the Services screen in place of the list, like People's and Galleries'. Back to list
 * and Cancel ask "Discard your changes?" when something changed, then call `onClose`; a save that lands closes it from
 * the screen. The screen remounts it for another service, or for a newer version of this one. */
export default function ServiceForm({
  initial,
  categories,
  busy,
  onSave,
  onClose,
}: {
  initial: Service | null;
  categories: ServiceCategory[];
  busy: boolean;
  onSave: (patch: Partial<Service>) => Promise<void>;
  onClose: () => void;
}) {
  const categoriesClean = useMemo(
    () => categories.filter((c) => c.slug !== "general").sort((a, b) => a.order - b.order),
    [categories],
  );
  const [start] = useState(() => serviceDraftOf(initial, categoriesClean));
  const [draft, setDraft] = useState<ServiceDraft>(start);
  const [saving, setSaving] = useState(false);
  const latestImageUrl = useLatest(draft.imageUrl);
  const prepare = usePhotoForSite();
  const discard = useConfirmDiscard(draftChanged(start, draft));

  function set<K extends keyof ServiceDraft>(key: K, value: ServiceDraft[K]) {
    setDraft((previous) => ({ ...previous, [key]: value }));
  }

  function discardCurrentImage() {
    if (latestImageUrl.current) cleanupUploadedAsset({ url: latestImageUrl.current });
  }

  const othersCategory = categoriesClean.find((c) => c.slug === "others") ?? null;
  const selectedCategory = categoriesClean.find((c) => c.id === draft.categoryId) ?? othersCategory ?? null;
  const locked = busy || saving;

  async function leave() {
    if (!locked && (await discard.confirm())) onClose();
  }

  async function save() {
    if (!selectedCategory) return;
    setSaving(true);
    try {
      const sp = draft.startingPrice.trim() === "" ? null : Number(draft.startingPrice);
      await onSave({
        name: draft.name.trim(),
        slug: draft.slug.trim(),
        categoryId: selectedCategory.id,
        description: draft.description.trim(),
        currency: draft.currency.trim() || "AED",
        startingPrice: sp !== null && Number.isFinite(sp) ? sp : null,
        imageUrl: draft.imageUrl.trim(),
        workPage: draft.workPage,
        isActive: draft.isActive,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <AdminPageHeader title="Services" actions={<BackToList onClick={() => void leave()} disabled={locked} />} />
      <section className="mx-auto mt-6 max-w-2xl rounded-[2rem] border p-5">
        <div className="text-sm font-medium">{initial ? "Edit service" : "Create service"}</div>

        <div className="mt-5 grid grid-cols-2 gap-4">
          <label className="text-sm">
            <div className="mb-1 text-muted-foreground">Name</div>
            <input value={draft.name} disabled={locked} onChange={(e) => set("name", e.target.value)} className={adminInputClasses()} />
          </label>

          <label className="text-sm">
            <div className="mb-1 text-muted-foreground">Slug</div>
            <input value={draft.slug} disabled={locked} onChange={(e) => set("slug", e.target.value)} className={adminInputClasses()} />
          </label>

          <label className="col-span-2 text-sm sm:col-span-1">
            <div className="mb-1 text-muted-foreground">Category</div>
            <select
              value={draft.categoryId}
              disabled={locked}
              onChange={(e) => set("categoryId", e.target.value)}
              className={adminInputClasses()}
            >
              {categoriesClean.map((c) => (
                <option key={c.id} value={c.id} disabled={!c.isActive}>
                  {c.name} ({c.slug}){c.isActive ? "" : " — inactive"}
                </option>
              ))}
            </select>
          </label>

          <WorkPageSelect
            className="col-span-2 sm:col-span-1"
            category={selectedCategory?.slug ?? "others"}
            value={draft.workPage}
            onChange={(value) => set("workPage", value)}
          />

          <label className="text-sm">
            <div className="mb-1 text-muted-foreground">Currency</div>
            <input value={draft.currency} disabled={locked} onChange={(e) => set("currency", e.target.value)} className={adminInputClasses()} />
          </label>

          <label className="text-sm">
            <div className="mb-1 text-muted-foreground">Starting Price</div>
            <input
              value={draft.startingPrice}
              disabled={locked}
              onChange={(e) => set("startingPrice", e.target.value.replace(/[^0-9.]/g, ""))}
              inputMode="decimal"
              className={adminInputClasses()}
              placeholder="Leave empty for null"
            />
          </label>

          <div className="col-span-2 space-y-2 text-sm">
            <div className="text-muted-foreground">Service Image</div>
            <div className="flex flex-wrap items-center gap-2">
              <CloudinaryUploadButton
                folder={CLOUDINARY_SERVICES_FOLDER}
                accept="image/*"
                label="Upload Image"
                disabled={locked}
                prepare={prepare}
                filled={Boolean(draft.imageUrl)}
                onUploaded={(u) => {
                  discardCurrentImage();
                  set("imageUrl", u.secureUrl);
                }}
              />
              <button
                type="button"
                disabled={locked}
                onClick={() => {
                  discardCurrentImage();
                  set("imageUrl", "");
                }}
                className={adminButtonClasses("default", "md")}
              >
                Clear
              </button>
            </div>

            <input
              value={draft.imageUrl}
              disabled={locked}
              onChange={(e) => set("imageUrl", e.target.value)}
              className={adminInputClasses("md", "md:text-xs")}
              placeholder="or paste image URL"
            />

            {draft.imageUrl ? (
              <div className="mt-2 overflow-hidden rounded-2xl border bg-muted">
                <Image
                  src={draft.imageUrl}
                  alt="Service image preview"
                  width={1400}
                  height={800}
                  className="h-48 w-full object-cover"
                  sizes="(max-width: 768px) 100vw, 672px"
                />
              </div>
            ) : null}
          </div>

          <label className="col-span-2 text-sm">
            <div className="mb-1 text-muted-foreground">Description</div>
            <textarea
              value={draft.description}
              disabled={locked}
              onChange={(e) => set("description", e.target.value)}
              className={adminInputClasses("md", "h-28")}
            />
          </label>

          <label className="col-span-2 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className={adminCheckboxClasses()}
              checked={draft.isActive}
              disabled={locked}
              onChange={(e) => set("isActive", e.target.checked)}
            />
            Active
          </label>
        </div>

        <div className="mt-6 flex flex-wrap gap-2">
          <button type="button" disabled={locked || !selectedCategory} onClick={() => void save()} className={adminButtonClasses("solid", "md")}>
            {saving ? (initial ? "Updating…" : "Creating…") : initial ? "Update" : "Create"}
          </button>
          <button type="button" disabled={locked} onClick={() => void leave()} className={adminButtonClasses("default", "md")}>
            Cancel
          </button>
        </div>
      </section>
      <ConfirmDialog dialog={discard.dialog} />
    </>
  );
}
