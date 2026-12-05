"use client";

import { useState } from "react";
import type { AdminActionFeedbackState } from "@/components/admin/action-feedback/AdminActionFeedback";
import { AdminButton } from "@/components/admin/AdminButton";
import { AdminCard } from "@/components/admin/AdminCard";
import { adminInputClasses } from "@/components/admin/admin-input";
import { RecordChangedDialog, useRecordChangedDialog } from "@/components/admin/record-changed/RecordChangedDialog";
import { useConfirmIdentity } from "@/components/admin/security/useConfirmIdentity";
import { useAdminSlice } from "@/hooks/useAdminData";
import { saveCollectionSettings } from "@/lib/client/nft-admin-api";
import { collectionSettingsForm, type CollectionSettings } from "@/lib/nft/collection-settings";
import { saveGuarded } from "@/lib/record-changed";

const FIELDS = [
  { key: "minimumPrice", label: "Minimum price", unit: "tez" },
  { key: "absoluteMinimum", label: "Absolute minimum", unit: "tez" },
  { key: "commercialMinimum", label: "Commercial rights minimum", unit: "tez" },
  { key: "royalty", label: "Default royalty", unit: "%" },
] as const;

type Form = ReturnType<typeof collectionSettingsForm>;

const CANCELLED = new Error("cancelled");

const gateway = (uri: string) => `https://gateway.pinata.cloud/ipfs/${uri.replace(/^ipfs:\/\//, "")}`;

/** The collection's prices and default royalty in one row — the Absolute minimum is written into every registration as
 * the contract's floor — then the licence every new token links to, by name, opening the file. Enter saves. */
export function CollectionSettingsForm({ setFeedback }: { setFeedback: (feedback: AdminActionFeedbackState) => void }) {
  const [nft, setNft] = useAdminSlice("nft");
  const [form, setForm] = useState<Form>(() => collectionSettingsForm(nft.settings));
  const [base, setBase] = useState(nft.settings.updatedAt);
  const [saving, setSaving] = useState(false);
  const changed = useRecordChangedDialog(() => setFeedback(null));
  const identity = useConfirmIdentity();

  function load(settings: CollectionSettings) {
    setForm(collectionSettingsForm(settings));
    setBase(settings.updatedAt);
    setNft((current) => ({ ...current, settings }));
  }

  // Each save — "Save mine over it" included — carries its own Face ID / Touch ID answer: an answer is good once.
  async function sendWithIdentity(expected: string | null) {
    const answer = await identity.answer();
    if (!answer) throw CANCELLED;
    return saveCollectionSettings(form, expected, answer);
  }

  async function save() {
    setSaving(true);
    try {
      const settings = await saveGuarded(
        base,
        (expected) => sendWithIdentity(expected ?? null),
        changed.ask,
        (current: CollectionSettings) => current.updatedAt,
        load
      );
      if (settings) {
        load(settings);
        setFeedback({ type: "ok", text: "Collection saved." });
      }
    } catch (error) {
      if (error === CANCELLED) return;
      setFeedback({ type: "err", text: `Not saved: ${error instanceof Error ? error.message : "no reason given"}` });
    } finally {
      setSaving(false);
    }
  }

  return (
    <AdminCard title="Collection settings" focusId="settings">
      <form
        className="grid grid-cols-2 items-end gap-3 px-5 py-3 lg:grid-cols-[repeat(4,minmax(0,1fr))_auto]"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {FIELDS.map((field) => (
          <label key={field.key} className="min-w-0 space-y-1">
            <span className="block text-xs font-medium text-muted-foreground">
              {field.label}
              <span className="sr-only"> ({field.unit})</span>
            </span>
            <span className="relative block">
              <input
                value={form[field.key]}
                onChange={(event) => setForm((current) => ({ ...current, [field.key]: event.target.value }))}
                inputMode="decimal"
                className={adminInputClasses("md", "pr-11")}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-muted-foreground"
              >
                {field.unit}
              </span>
            </span>
          </label>
        ))}
        <AdminButton type="submit" variant="solid" disabled={saving} className="col-span-2 justify-center lg:col-span-1">
          {saving ? "Saving…" : "Save"}
        </AdminButton>
      </form>
      <p className="border-t px-5 py-2.5 text-xs">
        <a href={gateway(nft.licence.uri)} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 wrap-anywhere">
          {nft.licence.name}
        </a>
      </p>
      <RecordChangedDialog dialog={changed.dialog} />
      {identity.dialog}
    </AdminCard>
  );
}
