"use client";

import type { ReactNode } from "react";
import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useMediaQuery } from "@/hooks/useMediaQuery";

/** Where the screen's title goes on a desktop: the admin's top bar, between the logo and the icons. */
export const ADMIN_TITLE_SLOT_ID = "admin-page-title";

const noSubscribe = () => () => {};

function useTitleSlot() {
  return useSyncExternalStore(noSubscribe, () => document.getElementById(ADMIN_TITLE_SLOT_ID), () => null);
}

/** A screen's title and its buttons. From 768px the title sits in the top bar and the buttons at the right of the
 * screen; on a phone the title starts the screen, with the buttons at the right under it. */
export function AdminPageHeader({
  title,
  actions,
  className = "",
}: {
  title: string;
  actions?: ReactNode;
  className?: string;
}) {
  const slot = useTitleSlot();
  const wide = useMediaQuery("(min-width: 768px)");
  const heading = <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere md:text-xl">{title}</h1>;
  const inBar = wide && slot;
  if (inBar && !actions) return createPortal(heading, slot);
  return (
    <div className={`flex flex-wrap items-center justify-between gap-3 ${className}`}>
      {inBar ? createPortal(heading, slot) : heading}
      {actions ? <div className="ml-auto flex flex-wrap items-center justify-end gap-2">{actions}</div> : null}
    </div>
  );
}
