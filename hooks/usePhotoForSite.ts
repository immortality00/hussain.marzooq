"use client";

import { useCallback } from "react";
import { useAdminSlice } from "@/hooks/useAdminData";
import { photoForSite } from "@/lib/client/photo-upload";

/** Brings one of his photos up to date with Media → Photo details on its way up: an admin upload button's `prepare`. */
export function usePhotoForSite() {
  const [details] = useAdminSlice("photoDetails");
  return useCallback((file: File) => photoForSite(file, details), [details]);
}
