"use client";

import { useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { pagePathFor, subscribePopupAddress } from "@/components/shared/popup-sequence/popup-address";

/**
 * The page on screen: the pathname, except while a popup shows its own address (DL1) — then the
 * page under every popup. The preloader and a person's own name go by the page, not the address.
 */
export function usePagePath(): string {
  const pathname = usePathname();
  return useSyncExternalStore(
    subscribePopupAddress,
    () => pagePathFor(pathname),
    () => pathname
  );
}
