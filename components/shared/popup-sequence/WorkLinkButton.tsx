"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/shared/Button";
import { useMediaQuery } from "@/hooks/useMediaQuery";

const NOTE_MS = 2000;

type Note = "copied" | "failed" | null;

/** A work's own address to send (DL1): the share sheet on a phone, the clipboard elsewhere. */
export function WorkLinkButton({ href, title }: { href: string; title: string }) {
  const touch = useMediaQuery("(pointer: coarse)");
  const [note, setNote] = useState<Note>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const share = touch && typeof navigator.share === "function";

  function show(next: Note) {
    setNote(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setNote(null), NOTE_MS);
  }

  async function send() {
    const url = new URL(href, window.location.origin).href;
    if (share) {
      // Closing the share sheet rejects: nothing to say.
      await navigator.share({ title, url }).catch(() => undefined);
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      show("copied");
    } catch {
      show("failed");
    }
  }

  return (
    <>
      <Button onClick={() => void send()}>
        {share ? "Share" : note === "copied" ? "Copied" : note === "failed" ? "Not copied" : "Copy link"}
      </Button>
      <span role="status" className="sr-only">
        {note === "copied" ? "Link copied." : note === "failed" ? "The link could not be copied." : ""}
      </span>
    </>
  );
}
