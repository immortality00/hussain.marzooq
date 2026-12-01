"use client";

import { useNow } from "@/hooks/useNow";
import { timeLeft } from "@/lib/nft/time-left";

/** "Ends in 2d 4h", "Starts in 12m": live, and nothing once the moment has passed (or before hydration). */
export function Countdown({ to, prefix, className }: { to: string | null; prefix: string; className?: string }) {
  const now = useNow();
  const left = now === null ? null : timeLeft(to, now);
  if (!left) return null;
  return (
    <span className={className}>
      {prefix} {left}
    </span>
  );
}
