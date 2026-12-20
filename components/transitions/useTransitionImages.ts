"use client";

import { useEffect, useState } from "react";

export const TRANSITION_IMAGES_PATH = "/api/transition-images";

/** Distinct, non-empty photo addresses from the route's answer; anything else is none. */
export function transitionImagesOf(data: unknown): string[] {
  const list = data && typeof data === "object" ? (data as { images?: unknown }).images : null;
  if (!Array.isArray(list)) return [];
  return Array.from(new Set(list.filter((url): url is string => typeof url === "string" && url.length > 0)));
}

/**
 * The page transition's photos, loaded once per visit after the page (the layout stays mounted across in-site
 * navigations, so one request serves the whole visit). Null until they arrive; empty when the library has none or
 * the request failed.
 */
export function useTransitionImages(enabled: boolean): string[] | null {
  const [images, setImages] = useState<string[] | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    fetch(TRANSITION_IMAGES_PATH)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: unknown) => {
        if (!cancelled) setImages(transitionImagesOf(data));
      })
      .catch(() => {
        if (!cancelled) setImages([]);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  return images;
}
