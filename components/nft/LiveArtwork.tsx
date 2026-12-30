"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLatest } from "@/hooks/useLatest";
import { cn } from "@/lib/utils";

/** The window grows out of its card in 350 ms and is nearly there by now: starting a page earlier would make it stutter. */
const START_AFTER_MS = 200;

/**
 * An interactive artwork playing. Over its cover (the NFT window) it starts as the window opens and fades in the moment
 * its page is there; alone (`alone`, its full-screen page) it is in the page's own HTML and starts with it. `cover` is
 * what shows when its page can't be reached; the window has it underneath already. Its page runs sealed off
 * (lib/nft/play-address.ts): it takes the mouse and the finger, never the keyboard, so Escape and the arrow keys stay
 * the site's.
 */
export function LiveArtwork({
  src,
  title,
  alone = false,
  cover = null,
  onShown,
}: {
  src: string;
  title: string;
  alone?: boolean;
  cover?: ReactNode;
  onShown?: () => void;
}) {
  const [started, setStarted] = useState(alone);
  // Its page answers (true), or can't be reached (false). A frame can't tell a page from the browser's own "can't
  // connect", and says "loaded" only once the artwork's own pictures are in, long after it plays: so it is asked.
  const [there, setThere] = useState<boolean | null>(alone || null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const shown = started && there === true;

  useEffect(() => {
    const stop = new AbortController();
    const timer = window.setTimeout(() => setStarted(true), START_AFTER_MS);
    fetch(src, { method: "HEAD", signal: stop.signal }).then(
      (res) => setThere(res.ok),
      () => !stop.signal.aborted && setThere(false)
    );
    return () => {
      stop.abort();
      window.clearTimeout(timer);
    };
  }, [src]);

  const onShownRef = useLatest(onShown);
  useEffect(() => {
    if (shown) onShownRef.current?.();
  }, [shown, onShownRef]);

  // A press on the artwork moves the focus into its frame, and with it every key. The first can come before this runs.
  useEffect(() => {
    function takeFocusBack() {
      window.setTimeout(() => {
        const frame = frameRef.current;
        if (frame && document.activeElement === frame) frame.closest<HTMLElement>('[role="dialog"], main')?.focus({ preventScroll: true });
      });
    }
    takeFocusBack();
    window.addEventListener("blur", takeFocusBack);
    return () => window.removeEventListener("blur", takeFocusBack);
  }, []);

  if (there === false) return cover;
  if (!started) return null;
  return (
    <iframe
      ref={frameRef}
      src={src}
      title={title}
      sandbox="allow-scripts"
      referrerPolicy="strict-origin-when-cross-origin"
      tabIndex={-1}
      className={cn(
        // Until its page draws a frame is see-through, but only in the page's own colour scheme.
        "absolute inset-0 h-full w-full border-0 [color-scheme:light] transition-opacity duration-300 ease-out motion-reduce:transition-none",
        shown ? "opacity-100" : "pointer-events-none opacity-0"
      )}
    />
  );
}
