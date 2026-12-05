"use client";

import { useEffect } from "react";
import { revealFocus } from "@/lib/client/list-return";

/**
 * Brings the section or row an alert opened into view (`?focus=`, lib/client/list-return.ts); the address keeps it,
 * so it stays outlined (components/admin/alerts/place.tsx) until he leaves. A target that appears only once data has
 * loaded is waited for until `ready`; one that never appears (an emptied list) falls back to its section
 * (`fallbackOf`), or to nothing.
 */
export function useRevealFocus(focus: string, ready: boolean, fallbackOf?: (focus: string) => string | null) {
  useEffect(() => {
    if (!focus) return;
    if (revealFocus(focus) || !ready) return;
    const fallback = fallbackOf?.(focus);
    if (fallback) revealFocus(fallback, { mark: true });
  }, [focus, ready, fallbackOf]);
}
