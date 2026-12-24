"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/shared/Button";
import { ModalPortal } from "@/components/shared/ModalPortal";

/**
 * The NFT page's pop-up for buying and offers: the cart, a collector's listing or an offer from the flipped card, a
 * collector's offers. A bottom sheet
 * on phones, a centred panel from 640px; its body scrolls while its footer (the total, the steps, the buttons) stays
 * in view. Closing it never stops a purchase: purchases belong to the page. It opens on Close, or with `focusForm` on
 * the footer's own field (`data-autofocus`).
 */
export function CollectSheet({
  title,
  onClose,
  children,
  footer,
  focusForm = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer: ReactNode;
  focusForm?: boolean;
}) {
  return (
    <ModalPortal onClose={onClose} label={title} className="fixed inset-0 z-[120] flex items-end justify-center bg-black/70 sm:items-center sm:p-4">
      <div
        className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-[2rem] border bg-background shadow-2xl sm:rounded-[2rem]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b p-4">
          <h2 className="text-lg font-semibold">{title}</h2>
          <Button data-autofocus={focusForm ? undefined : true} onClick={onClose}>
            Close
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4" data-lenis-prevent>
          {children}
        </div>
        {footer ? <div className="space-y-3 border-t p-4">{footer}</div> : null}
      </div>
    </ModalPortal>
  );
}
