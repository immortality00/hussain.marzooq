"use client";

import { adminButtonClasses } from "@/components/admin/AdminButton";
import type { NftWhere } from "../../lib/useNftMintState";

const CHOICES: { value: NftWhere; label: string }[] = [
  { value: "site", label: "Minted on hussain.art" },
  { value: "elsewhere", label: "Available elsewhere" },
];

/** Where a new NFT lives: minted from this site's contracts, or on a marketplace (typed by hand). */
export function NftWhereChoice({ value, onChange }: { value: NftWhere; onChange: (value: NftWhere) => void }) {
  return (
    <div role="radiogroup" aria-label="Where it lives" className="flex flex-wrap gap-2">
      {CHOICES.map((choice) => (
        <button
          key={choice.value}
          type="button"
          role="radio"
          aria-checked={value === choice.value}
          onClick={() => onChange(choice.value)}
          className={adminButtonClasses("default", "md", value === choice.value ? "bg-accent" : "")}
        >
          {choice.label}
        </button>
      ))}
    </div>
  );
}
