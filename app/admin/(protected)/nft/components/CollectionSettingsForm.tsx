"use client";

import { useState } from "react";
import type { AdminActionFeedbackState } from "@/components/admin/action-feedback/AdminActionFeedback";
import { AdminButton } from "@/components/admin/AdminButton";
import { adminInputClasses } from "@/components/admin/admin-input";
import { RecordChangedDialog, useRecordChangedDialog } from "@/components/admin/record-changed/RecordChangedDialog";
import { useAdminSlice } from "@/hooks/useAdminData";
import { saveCollectionSettings } from "@/lib/client/nft-admin-api";
import { collectionSettingsForm, type CollectionSettings } from "@/lib/nft/collection-settings";
import { saveGuarded } from "@/lib/record-changed";

const FIELDS = [
  { key: "minimumPrice", label: "Minimum price (tez)" },
  { key: "absoluteMinimum", label: "Absolute minimum (tez)" },
  { key: "commercialMinimum", label: "Commercial rights minimum (tez)" },
  { key: "royalty", label: "Default royalty %" },
] as const;

type Form = ReturnType<typeof collectionSettingsForm>;

const gateway = (uri: string) => `https://gateway.pinata.cloud/ipfs/${uri.replace(/^ipfs:\/\//, "")}`;

/** The collection's prices: the Absolute minimum is written into every registration as the contract's floor. */
export function CollectionSettingsForm({ setFeedback }: { setFeedback: (feedback: AdminActionFeedbackState) => void }) {
  const [nft, setNft] = useAdminSlice("nft");
  const [form, setForm] = useState<Form>(() => collectionSettingsForm(nft.settings));
  const [base, setBase] = useState(nft.settings.updatedAt);
  const [saving, setSaving] = useState(false);
  const changed = useRecordChangedDialog(() => setFeedback(null));

  function load(settings: CollectionSettings) {
    setForm(collectionSettingsForm(settings));
    setBase(settings.updatedAt);
    setNft((current) => ({ ...current, settings }));
  }

  async function save() {
    setSaving(true);
    try {
      const settings = await saveGuarded(
        base,
        (expected) => saveCollectionSettings(form, expected ?? null),
        changed.ask,
        (current: CollectionSettings) => current.updatedAt,
        load
      );
      if (settings) {
        load(settings);
        setFeedback({ type: "ok", text: "Collection saved." });
      }
    } catch (error) {
      setFeedback({ type: "err", text: `Not saved: ${error instanceof Error ? error.message : "no reason given"}` });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-4 rounded-3xl border p-5">
      <p className="text-sm font-medium">Collection · Tezos {nft.networkLabel}</p>
      <div className="grid gap-4 md:grid-cols-2">
        {FIELDS.map((field) => (
          <label key={field.key} className="space-y-2">
            <span className="text-sm font-medium">{field.label}</span>
            <input
              value={form[field.key]}
              onChange={(event) => setForm((current) => ({ ...current, [field.key]: event.target.value }))}
              inputMode="decimal"
              className={adminInputClasses()}
            />
          </label>
        ))}
      </div>
      <p className="text-xs text-muted-foreground wrap-anywhere">
        {nft.licence.name} ·{" "}
        <a href={gateway(nft.licence.uri)} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
          {nft.licence.uri}
        </a>
      </p>
      <AdminButton variant="solid" disabled={saving} onClick={() => void save()}>
        {saving ? "Saving…" : "Save"}
      </AdminButton>
      <RecordChangedDialog dialog={changed.dialog} />
    </section>
  );
}
