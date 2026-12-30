"use client";

import { useEffect, type RefObject } from "react";
import { containBox } from "@/lib/client/expand-origin";

/**
 * Where the artwork's own top-left corner is inside its frame: the popup shows it whole
 * (object-contain), so a tall piece leaves dark bars at its sides and a wide one above and
 * below. Written as --art-left / --art-top / --art-right on the frame, so the status badge and the
 * "You own" label sit on the artwork as they do on the card — not across its edge. `fills`: an interactive
 * artwork plays over its cover, edge to edge.
 */
export function useArtworkCorner(frameRef: RefObject<HTMLElement | null>, fills = false) {
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;

    function measure() {
      const media = frame!.querySelector<HTMLImageElement | HTMLVideoElement>("img, video");
      const width = media instanceof HTMLVideoElement ? media.videoWidth : media?.naturalWidth;
      const height = media instanceof HTMLVideoElement ? media.videoHeight : media?.naturalHeight;
      const box = { left: 0, top: 0, width: frame!.clientWidth, height: frame!.clientHeight };
      const fit = !fills && width && height ? containBox(box, width / height) : box;
      frame!.style.setProperty("--art-left", `${fit.left}px`);
      frame!.style.setProperty("--art-top", `${fit.top}px`);
      // The top-right corner too, for the "You own" label opposite the status badge.
      frame!.style.setProperty("--art-right", `${Math.max(0, box.width - fit.left - fit.width)}px`);
    }

    const resize = new ResizeObserver(measure);
    resize.observe(frame);
    frame.addEventListener("load", measure, true);
    frame.addEventListener("loadedmetadata", measure, true);
    return () => {
      resize.disconnect();
      frame.removeEventListener("load", measure, true);
      frame.removeEventListener("loadedmetadata", measure, true);
    };
  }, [frameRef, fills]);
}
