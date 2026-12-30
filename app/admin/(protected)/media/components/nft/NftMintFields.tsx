"use client";

import { useId } from "react";
import { AdminToggle } from "@/components/admin/AdminToggle";
import { adminInputClasses } from "@/components/admin/admin-input";
import { PriceInput } from "@/components/admin/nft/PriceInput";
import { WalletBar } from "@/components/admin/nft/WalletBar";
import { CurrencyMark } from "@/components/nft/CurrencyMark";
import { mutezToTez } from "@/lib/nft/mint-fields";
import type { PriceLimits } from "@/lib/nft/price-limits";
import type { useMediaEditorState } from "../../lib/editor-state";
import type { NftEditionType } from "../../lib/types";
import { NftFileField } from "./NftFileField";

type Editor = ReturnType<typeof useMediaEditorState>;

function SwitchRow({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (next: boolean) => void; disabled?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border px-4 py-3">
      <span className="text-sm font-medium">{label}</span>
      <AdminToggle label={label} checked={checked} onChange={onChange} disabled={disabled} />
    </div>
  );
}

function Field({ label, note, children }: { label: string; note?: string; children: React.ReactNode }) {
  return (
    <label className="space-y-2">
      <span className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium">{label}</span>
        {note ? <span className="font-mono text-[11px] tracking-[0.2em] text-muted-foreground">{note}</span> : null}
      </span>
      {children}
    </label>
  );
}

/** A price field: its label, then the input with its limits said under it (outside the label, so it isn't read as the name). */
function PriceField(props: { label: string; note?: string; value: string; onChange: (value: string) => void; limits: PriceLimits; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium">{props.label}</span>
        {props.note ? <span className="font-mono text-[11px] tracking-[0.2em] text-muted-foreground">{props.note}</span> : null}
      </label>
      <PriceInput id={id} value={props.value} onChange={props.onChange} limits={props.limits} disabled={props.disabled} />
    </div>
  );
}

/** A new artwork minted on hussain.art: its original, edition, price and rights. Title and the rest come from Details. */
export function NftMintFields({ editor }: { editor: Editor }) {
  const { mint } = editor;
  const single = editor.nftEditionType === "1/1";
  const minimum = mint.settings.minimumPriceMutez;

  return (
    <section className="space-y-5 rounded-3xl border p-5">
      <WalletBar />
      <NftFileField file={mint.file} page={mint.page} onPick={mint.setOriginal} />

      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <CurrencyMark currency="XTZ" /> Tezos · {mint.networkLabel}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Edition">
          <select
            value={editor.nftEditionType}
            onChange={(event) => editor.setNftEditionType(event.target.value as NftEditionType)}
            className={adminInputClasses()}
          >
            <option value="1/1">Unique edition</option>
            <option value="limited">Limited edition</option>
            <option value="open">Open edition</option>
          </select>
        </Field>

        {editor.nftEditionType === "limited" ? (
          <Field label="Copies">
            <input value={editor.nftEditionsTotal} onChange={(e) => editor.setNftEditionsTotal(e.target.value)} inputMode="numeric" className={adminInputClasses()} />
          </Field>
        ) : editor.nftEditionType === "open" ? (
          <Field label="Open until">
            <input type="datetime-local" value={editor.nftOpenUntil} onChange={(e) => editor.setNftOpenUntil(e.target.value)} className={adminInputClasses()} />
          </Field>
        ) : null}

        <PriceField
          label="Price"
          note={minimum !== null && !mint.free ? `MIN ${mutezToTez(minimum)}` : undefined}
          value={mint.free ? "" : editor.nftPrice}
          onChange={editor.setNftPrice}
          disabled={mint.free}
          limits={{ lowestMutez: mint.settings.absoluteMinimumMutez, lowestName: "absolute minimum", minimumMutez: minimum }}
        />

        {!single ? (
          <Field label="Copies per wallet">
            <input value={mint.maxPerWallet} onChange={(e) => mint.setMaxPerWallet(e.target.value.replace(/[^\d]/g, ""))} inputMode="numeric" className={adminInputClasses()} />
          </Field>
        ) : null}

        <Field label="Royalty %">
          <input value={mint.royalty} onChange={(e) => mint.setRoyalty(e.target.value)} inputMode="decimal" className={adminInputClasses()} />
        </Field>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <SwitchRow label="Free" checked={mint.free} onChange={mint.setFree} />
        <SwitchRow label="Show people's names" checked={mint.showPeople} onChange={mint.setShowPeople} />
        {single ? <SwitchRow label="Commercial rights" checked={mint.commercial} onChange={mint.setCommercial} /> : null}
        {single && mint.commercial ? (
          <PriceField
            label="Commercial price"
            note={mint.settings.commercialMinimumMutez !== null ? `MIN ${mutezToTez(mint.settings.commercialMinimumMutez)}` : undefined}
            value={mint.commercialPrice}
            onChange={mint.setCommercialPrice}
            limits={{ lowestMutez: mint.settings.commercialMinimumMutez, lowestName: "commercial rights minimum" }}
          />
        ) : null}
      </div>
    </section>
  );
}
