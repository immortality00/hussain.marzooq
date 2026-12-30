"use client";

import { useEffect, useSyncExternalStore, type RefObject } from "react";
import { leavePopupAddress, pushPopupAddress, subscribePopupAddress } from "@/components/shared/popup-sequence/popup-address";

/**
 * The NFT window's interactive artwork filling the screen, playing on where it is: its frame is never moved or loaded
 * again. Full screen is a history step over the window's, at the artwork's own full-screen address (the one to send), and
 * the address alone says whether it is on: Escape, the button and the browser's Back all lead back to the window.
 */
export function useFullScreen(path: string | null, frameRef: RefObject<HTMLElement | null>) {
  const full = useSyncExternalStore(
    subscribePopupAddress,
    () => path !== null && window.location.pathname === path,
    () => false
  );

  useEffect(() => {
    if (!full) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") leavePopupAddress(path);
      // The way out is the only control on screen; the window's own are behind the artwork.
      else if (event.key === "Tab") event.preventDefault();
    }
    const dialog = frameRef.current?.closest<HTMLElement>('[role="dialog"]');
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      // The button that had the focus is gone: the window takes it, and keeps the keys.
      dialog?.focus({ preventScroll: true });
    };
  }, [full, path, frameRef]);

  return {
    full,
    enter: () => path !== null && pushPopupAddress(path, document.title),
    exit: () => leavePopupAddress(path),
  };
}
