"use client";

import { useEffect, useRef, useState } from "react";
import { useLatest } from "@/hooks/useLatest";
import { workPageTitle } from "@/lib/media-address";
import {
  addressUnderPopup,
  forgetPopupAddress,
  isPopupStepOn,
  leavePopupAddress,
  markPopupArrival,
  popupEntryOf,
  pushPopupAddress,
  replacePopupAddress,
  showPageAddress,
  type PopupPage,
} from "./popup-address";

/** What a popup shows: a work or an exhibition city, with its own address when it has one (DL1). */
export type PopupItem = { id: string; title?: string; href?: string | null };

const titleOf = (item: PopupItem) => workPageTitle(item.title ?? "");

/**
 * The item a popup's history step shows: the popup on top, or the one under it (a city under its
 * work). `pathname` is Next.js's: during a navigation it renders the new page before the browser's
 * address moves, and the old address must never open a popup on the new page.
 */
export function itemAtAddress<T extends PopupItem>(items: readonly T[], pathname: string | null): T | null {
  if (typeof window === "undefined" || !popupEntryOf(window.history.state)) return null;
  if (window.location.pathname !== pathname) return null;
  const under = addressUnderPopup();
  return items.find((item) => item.href === pathname) ?? items.find((item) => item.href && item.href === under) ?? null;
}

/**
 * Keeps the address with the item a popup shows. `open` adds a history step at its address; a move to
 * another item changes it in place; `leave` (Close) goes back to what was under it. Back closes the
 * popup (`closeRequest` asks it to, so it plays its close), Forward opens it again, and a return to a
 * step opens what it showed. A step left at an address this popup owns (`ownsAddress`) with nothing to
 * show it returns to what was under it. `basePath` is the page under every popup (`usePagePath`).
 */
export function usePopupAddress<T extends PopupItem>({
  items,
  active,
  page,
  show,
  hydrated,
  pathname,
  basePath,
  ownsAddress,
}: {
  items: T[];
  active: T | null;
  page: PopupPage | null;
  show: (item: T | null) => void;
  hydrated: boolean;
  pathname: string;
  basePath: string;
  ownsAddress: (path: string) => boolean;
}) {
  const [closeRequest, setCloseRequest] = useState(0);
  // The address this popup put on screen; null while another popup's is on top or this one is closed.
  const mine = useRef<string | null>(null);
  const itemsRef = useLatest(items);
  const activeRef = useLatest(active);
  const pageRef = useLatest(page);
  const showRef = useLatest(show);
  const baseRef = useLatest(basePath);
  const ownsRef = useLatest(ownsAddress);
  const activeId = active?.id ?? null;
  const activeHref = active?.href ?? null;

  useEffect(() => {
    const item = activeRef.current;
    if (!item) return;
    const here = window.location.pathname;
    if (item.href && here === item.href) {
      markPopupArrival(item.href, titleOf(item), pageRef.current);
      mine.current = item.href;
      return;
    }
    // A move to another item, while this popup's address is the one on screen.
    if (mine.current === null || here !== mine.current) return;
    if (item.href) replacePopupAddress(item.href, titleOf(item));
    else showPageAddress();
    mine.current = window.location.pathname;
  }, [activeId, activeHref, activeRef, pageRef]);

  useEffect(() => {
    function onPopState() {
      // Only a step over this page: a Back that leaves for another page opens nothing here.
      const over = isPopupStepOn(baseRef.current);
      const here = window.location.pathname;
      const under = addressUnderPopup();
      const onTop = over ? itemsRef.current.find((item) => item.href === here) : undefined;
      const beneath = over && !onTop ? itemsRef.current.find((item) => item.href && item.href === under) : undefined;
      const item = onTop ?? beneath;
      if (item) {
        if (onTop) mine.current = here;
        if (activeRef.current?.id !== item.id) showRef.current(item);
        return;
      }
      mine.current = null;
      if (activeRef.current) setCloseRequest((count) => count + 1);
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [activeRef, baseRef, itemsRef, showRef]);

  useEffect(() => {
    if (!hydrated || activeId !== null || !popupEntryOf(window.history.state)) return;
    if (ownsRef.current(window.location.pathname) && !itemAtAddress(itemsRef.current, pathname)) forgetPopupAddress();
  }, [hydrated, activeId, itemsRef, ownsRef, pathname]);

  return {
    closeRequest,
    open: (item: T) => {
      if (!item.href || window.location.pathname === item.href) return;
      pushPopupAddress(item.href, titleOf(item));
      mine.current = item.href;
    },
    leave: () => {
      leavePopupAddress(mine.current);
      mine.current = null;
    },
  };
}
