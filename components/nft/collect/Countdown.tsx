"use client";

import { useNow } from "@/hooks/useNow";
import { timerText } from "@/lib/nft/time-left";

/** "Ends in 04:13:45", "Starts in 2d 01:00:00": a bold timer, live; nothing once the moment has passed (or before hydration). */
export function Countdown({ to, prefix, className }: { to: string | null; prefix: string; className?: string }) {
  const now = useNow();
  const timer = now === null ? null : timerText(to, now);
  if (!timer) return null;
  return (
    <span className={className}>
      {prefix} <span className="font-semibold text-foreground tabular-nums">{timer}</span>
    </span>
  );
}
