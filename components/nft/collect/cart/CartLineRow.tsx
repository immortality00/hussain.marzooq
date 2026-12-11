"use client";

import Link from "next/link";
import { X } from "lucide-react";
import SmartImage from "@/components/shared/SmartImage";
import type { LineCheck } from "@/lib/nft/cart";
import type { PurchaseTerms } from "@/lib/nft/purchase";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import { QuantityStepper } from "../QuantityStepper";
import { TezPrice } from "../TezPrice";

const REMOVE =
  "hm-press hm-press-quick grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-foreground/10 hover:text-foreground disabled:opacity-40";

/**
 * One artwork in the cart: its picture and title (linked to its own page), its price as the page knows it now, the
 * copies up to what its listing allows, its commercial rights on a 1/1 that offers them, and Remove. What keeps it
 * out of the checkout — or what changed when checkout re-read it — is said under it.
 */
export function CartLineRow({
  check,
  item,
  terms,
  note,
  disabled,
  onRemove,
  onChange,
}: {
  check: LineCheck;
  item: PublicNftItem | null;
  terms: PurchaseTerms | null;
  /** What checkout found for it (a change, or the contracts' refusal). */
  note: string | null;
  disabled: boolean;
  onRemove: () => void;
  onChange: (patch: { quantity?: number; commercial?: boolean }) => void;
}) {
  const title = item?.title || "An artwork";
  const { purchase } = check;
  const rightsOffered = terms?.commercialPriceMutez ?? null;
  const showRights = Boolean(terms && (rightsOffered !== null || check.line.commercial));
  const say = note ?? check.refusal;

  return (
    <li className="flex gap-3 py-3">
      <div className="relative size-14 shrink-0 overflow-hidden rounded-xl bg-muted">
        {item?.mediaUrl && item.mediaType === "image" ? (
          <SmartImage src={item.mediaUrl} alt="" fill sizes="56px" className="object-cover" />
        ) : null}
      </div>
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex items-start justify-between gap-2">
          {item ? (
            <Link href={item.href} className="min-w-0 pt-1 font-semibold wrap-anywhere hover:underline hover:underline-offset-4">
              {title}
            </Link>
          ) : (
            <span className="pt-1 font-semibold">{title}</span>
          )}
          <button type="button" aria-label={`Remove “${title}”`} className={REMOVE} disabled={disabled} onClick={onRemove}>
            <X aria-hidden className="size-4" />
          </button>
        </div>

        {terms && terms.priceMutez !== null && purchase ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="font-semibold">
              <TezPrice mutez={terms.priceMutez} />
              {purchase.quantity > 1 ? <span className="font-normal text-muted-foreground"> × {purchase.quantity}</span> : null}
            </span>
            {terms.maxQuantity > 1 && !check.line.commercial ? (
              <QuantityStepper
                value={purchase.quantity}
                max={terms.maxQuantity}
                disabled={disabled}
                onChange={(quantity) => onChange({ quantity })}
              />
            ) : null}
          </div>
        ) : null}

        {showRights ? (
          <label className="flex items-center gap-2.5 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-foreground"
              checked={check.line.commercial}
              disabled={disabled}
              onChange={(event) => onChange({ commercial: event.target.checked, quantity: 1 })}
            />
            <span>
              With commercial rights
              {rightsOffered !== null ? (
                <>
                  {" "}
                  · +<TezPrice mutez={rightsOffered} />
                </>
              ) : null}
            </span>
          </label>
        ) : null}

        {say ? (
          <p role="status" className="text-sm">
            {say}
          </p>
        ) : null}
      </div>
    </li>
  );
}
