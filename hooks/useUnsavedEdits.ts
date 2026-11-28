"use client";

import { useEffect } from "react";
import { noteUnsavedEdits } from "@/lib/client/unsaved-edits";

/** While `dirty`, the screen counts as holding unsaved edits (a pull to refresh asks before reloading over them). */
export function useUnsavedEdits(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const id = Symbol("unsaved edits");
    noteUnsavedEdits(id, true);
    return () => noteUnsavedEdits(id, false);
  }, [dirty]);
}
