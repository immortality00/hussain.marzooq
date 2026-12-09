"use client";

import { useEffect } from "react";
import { rememberVisit } from "@/lib/client/visit-source";

/** Notes where the visit came from on its first page (public pages only — SiteFrame renders nothing of this on admin). */
export function VisitSourceCapture() {
  useEffect(() => {
    rememberVisit();
  }, []);
  return null;
}
