"use client";

import { useState } from "react";
import { AdminActionFeedback } from "@/components/admin/action-feedback/AdminActionFeedback";
import { AdminButton } from "@/components/admin/AdminButton";
import { AdminCard } from "@/components/admin/AdminCard";
import { ConfirmDialog } from "@/components/admin/choice-dialog/ConfirmDialog";
import { TextAreaField, TextField } from "@/components/admin/page-sections/fields";
import { RecordChangedDialog, useRecordChangedDialog } from "@/components/admin/record-changed/RecordChangedDialog";
import { errorMessage, useAdminAction } from "@/hooks/useAdminAction";
import { useAdminSlice } from "@/hooks/useAdminData";
import { useUnsavedChangesGuard } from "@/hooks/useUnsavedChangesGuard";
import { savePhotoDetails } from "@/lib/client/photo-details-api";
import {
  PHOTO_DETAIL_FIELDS,
  PHOTO_DETAIL_LABELS,
  photoDetailsForSave,
  startingPhotoDetails,
  type PhotoDetailField,
  type PhotoDetails,
  type PhotoDetailValues,
} from "@/lib/photo-details";
import { formChanged } from "@/lib/form-changed";
import { PHOTO_USAGE_TERMS } from "@/lib/nft/licences";
import { saveGuarded } from "@/lib/record-changed";
import { normalizeSearchProfile } from "@/lib/seo/search-profile";

const SITE = "https://hussain.art";
const CREDIT: PhotoDetailField[] = ["name", "jobTitle", "copyright"];
const CONTACT: PhotoDetailField[] = ["website", "instagram", "email", "phone", "city", "country"];

const valuesOf = (details: PhotoDetails) => Object.fromEntries(PHOTO_DETAIL_FIELDS.map((field) => [field, details[field]])) as PhotoDetailValues;

/** What every photo uploaded in the admin says about him. Before the first save it starts from what the site already
 * says (About → Search profile). */
export function PhotoDetailsForm() {
  const [stored, setStored] = useAdminSlice("photoDetails");
  const [pages] = useAdminSlice("pages");
  const [start, setStart] = useState(() =>
    stored.updatedAt ? valuesOf(stored) : startingPhotoDetails(normalizeSearchProfile((pages.sections.about as { profile?: unknown } | undefined)?.profile), { website: SITE, usageTerms: PHOTO_USAGE_TERMS })
  );
  const [form, setForm] = useState(start);
  const [base, setBase] = useState(stored.updatedAt);
  const [saving, setSaving] = useState(false);
  const { feedback, notify, setFeedback } = useAdminAction({ autoDismiss: true });
  const changed = useRecordChangedDialog(() => setFeedback(null));
  const leaving = useUnsavedChangesGuard(formChanged(form, start));

  function load(details: PhotoDetails) {
    setStart(valuesOf(details));
    setForm(valuesOf(details));
    setBase(details.updatedAt);
    setStored(details);
  }

  async function save() {
    setSaving(true);
    try {
      const saved = await saveGuarded(base, (expected) => savePhotoDetails(form, expected), changed.ask, (current: PhotoDetails) => current.updatedAt, load);
      if (!saved) return;
      load(saved);
      notify("ok", "Photo details saved.");
    } catch (error) {
      notify("err", `Not saved: ${errorMessage(error, "no reason given")}`);
    } finally {
      setSaving(false);
    }
  }

  const field = (key: PhotoDetailField) => (
    <TextField
      key={key}
      label={PHOTO_DETAIL_LABELS[key]}
      value={form[key]}
      invalid={!photoDetailsForSave({ name: "—", [key]: form[key] }).ok}
      onChange={(value) => setForm((current) => ({ ...current, [key]: value }))}
    />
  );

  return (
    <form
      className="mt-4 space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <AdminActionFeedback feedback={feedback} />
      <AdminCard title="Credit">
        <div className="grid gap-3 px-5 py-4 sm:grid-cols-3">
          {CREDIT.map(field)}
          <div className="sm:col-span-3">
            <TextAreaField
              label={PHOTO_DETAIL_LABELS.usageTerms}
              value={form.usageTerms}
              fit
              onChange={(usageTerms) => setForm((current) => ({ ...current, usageTerms }))}
            />
          </div>
        </div>
      </AdminCard>
      <AdminCard title="Contact">
        <div className="grid gap-3 px-5 py-4 sm:grid-cols-2 lg:grid-cols-3">{CONTACT.map(field)}</div>
      </AdminCard>
      <div className="flex items-center justify-end gap-3">
        {base ? null : <span className="text-xs text-muted-foreground">Not saved yet</span>}
        <AdminButton type="submit" variant="solid" disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </AdminButton>
      </div>
      <RecordChangedDialog dialog={changed.dialog} />
      <ConfirmDialog dialog={leaving} />
    </form>
  );
}
