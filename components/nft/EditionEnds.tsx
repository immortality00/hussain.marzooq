"use client";

import { useNow } from "@/hooks/useNow";
import { localDateTime, timerText } from "@/lib/nft/time-left";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import { openEditionEnd } from "./lib";

type EditionEnd = { timer: string } | { endedAt: string } | null;

/** An open edition's end, live: the timer to it ("04:13:45"), or when it ended; null with no end or before hydration. */
function useEditionEnd(item: PublicNftItem): EditionEnd {
  const now = useNow();
  const end = openEditionEnd(item);
  if (now === null || !end) return null;
  const timer = timerText(end, now);
  return timer ? { timer } : { endedAt: end };
}

/** True from the second an open edition's end passes, so the card turns to its Ended stamp without a reload. */
export function useEditionEnded(item: PublicNftItem): boolean {
  const end = useEditionEnd(item);
  return end !== null && "endedAt" in end;
}

/** On the card's face, at the right of its edition line: "Ends in 04:13:45", the timer bold. Ended, the stamp says it. */
export function EditionEndsInline({ item, className }: { item: PublicNftItem; className?: string }) {
  const end = useEditionEnd(item);
  if (!end || !("timer" in end)) return null;
  return (
    <span className={className}>
      Ends in <span className="ml-1 text-sm font-semibold tracking-[0.04em] text-white">{end.timer}</span>
    </span>
  );
}

/** On the flipped card, a row of its details above the price: the timer, then when it ended, in the visitor's time. */
export function EditionEndsRow({ item }: { item: PublicNftItem }) {
  const end = useEditionEnd(item);
  if (!end) return null;
  return (
    <div className="flex items-baseline justify-between gap-4 border-t border-white/10 pt-3.5">
      <dt className="font-mono text-[11px] uppercase tracking-[0.2em] text-white/50">{"timer" in end ? "Ends in" : "Ended"}</dt>
      <dd className="text-right font-semibold text-white tabular-nums">{"timer" in end ? end.timer : localDateTime(end.endedAt)}</dd>
    </div>
  );
}
