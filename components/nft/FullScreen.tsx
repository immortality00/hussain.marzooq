"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Maximize2, X } from "lucide-react";
import { cn } from "@/lib/utils";

// An interactive artwork filling the screen: the button that opens it, on its corner in the NFT window, and the way out,
// at the top right of the screen.

const GLASS =
  "hm-press absolute z-10 inline-flex h-11 items-center rounded-full border border-white/30 bg-black/45 text-white backdrop-blur-[6px] hover:border-white hover:bg-white hover:text-black focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-white";

/** A real link to the artwork's full-screen address, so it opens in a new tab too; a plain press fills the screen here. */
export function FullScreenLink({ href, onEnter }: { href: string; onEnter: () => void }) {
  return (
    <a
      href={href}
      data-no-transition
      aria-label="Full screen"
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        onEnter();
      }}
      className={cn(GLASS, "right-4 bottom-4 w-11 justify-center")}
    >
      <Maximize2 className="size-5" aria-hidden />
    </a>
  );
}

const EXIT = cn(GLASS, "top-[calc(env(safe-area-inset-top)_+_1rem)] right-[calc(env(safe-area-inset-right)_+_1rem)] gap-3 pr-3 pl-4");

function ExitMark() {
  return (
    <>
      <span className="hm-wordmark h-6" />
      <X className="size-5" aria-hidden />
    </>
  );
}

/** Out of full screen, back to the NFT window it plays in. */
export function ExitFullScreen({ onExit }: { onExit: () => void }) {
  return (
    <button type="button" autoFocus onClick={onExit} aria-label="Exit full screen" className={EXIT}>
      <ExitMark />
    </button>
  );
}

/** On the full-screen address itself, opened from a link someone sent: out to the artwork's page, with Escape too. */
export function ExitToArtwork({ href }: { href: string }) {
  const router = useRouter();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") router.push(href);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [href, router]);

  return (
    <Link href={href} data-no-transition aria-label="Exit full screen" className={EXIT}>
      <ExitMark />
    </Link>
  );
}
