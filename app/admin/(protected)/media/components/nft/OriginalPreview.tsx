"use client";

import { useCallback } from "react";

/**
 * An artwork's original while only the browser holds it. The file's temporary address is made with the element that
 * shows it and let go with it, so it always outlives the element: a step opened again, or React's development build
 * starting everything twice, never leaves a broken picture.
 */
export function OriginalPreview({ file, alt, className, loops = false }: { file: File; alt: string; className: string; loops?: boolean }) {
  const show = useCallback(
    (element: HTMLImageElement | HTMLVideoElement | null) => {
      if (!element) return;
      const address = URL.createObjectURL(file);
      element.src = address;
      return () => URL.revokeObjectURL(address);
    },
    [file],
  );

  return file.type.startsWith("video/") ? (
    <video ref={show} className={className} muted playsInline controls={!loops} autoPlay={loops} loop={loops} />
  ) : (
    // eslint-disable-next-line @next/next/no-img-element -- a local file the browser holds, not a site image
    <img ref={show} alt={alt} className={className} />
  );
}
