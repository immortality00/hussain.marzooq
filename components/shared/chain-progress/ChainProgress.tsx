"use client";

import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { linesInOrder, PROGRESS_LINE_MS, type LinePool } from "@/lib/nft/progress-lines";
import { OpenWalletApp } from "./OpenWalletApp";

export type ProgressStep = { key: string; label: string };

/** Where the operation stands on the chain: the block it landed in (null until then), the latest block, and
 * how many blocks after it make it final (0 when landing is enough, as for a purchase). */
export type ChainBlocks = { level: number | null; head: number | null; needed: number };

type Props = {
  steps: ProgressStep[];
  /** The key of the step under way. */
  current: string;
  /** The plain words for it. */
  text: string;
  /** Which lines rotate under it, in the order this transaction's seed gives. */
  pool: LinePool;
  seed: number;
  /** A real figure for the step: an upload's percentage. */
  detail?: ReactNode;
  blocks?: ChainBlocks | null;
  className?: string;
};

const pad = (value: number) => String(value).padStart(2, "0");

/**
 * A mint's or a purchase's progress while it runs (NFT3c Gate 2): the steps as a track, the step under way in
 * plain words with its real figures, and a line under it that changes every few seconds. It stays until the
 * chain answers; then the caller shows the site's usual success or failure in its place.
 */
export function ChainProgress({ steps, current, text, pool, seed, detail, blocks, className }: Props) {
  const index = Math.max(0, steps.findIndex((step) => step.key === current));
  return (
    <div className={cn("space-y-3", className)}>
      <ol aria-hidden className="flex gap-1">
        {steps.map((step, i) => (
          <li
            key={step.key}
            className={cn(
              "h-1 flex-1 rounded-full transition-colors duration-300",
              i < index ? "bg-foreground" : i === index ? "hm-progress-current bg-foreground" : "bg-foreground/15"
            )}
          />
        ))}
      </ol>
      <div className="flex items-baseline justify-between gap-3">
        <p role="status" aria-live="polite" className="text-sm font-medium">
          {text}
        </p>
        <span aria-hidden className="shrink-0 font-mono text-[11px] tracking-[0.2em] text-muted-foreground">
          {pad(index + 1)} / {pad(steps.length)}
        </span>
      </div>
      {blocks ? <BlockRow blocks={blocks} /> : null}
      {detail ? <div className="font-mono text-[11px] tracking-[0.2em] text-muted-foreground">{detail}</div> : null}
      <RotatingLine key={pool} pool={pool} seed={seed} />
      <OpenWalletApp />
    </div>
  );
}

/** The blocks the operation needs: the one it lands in, then each block after it until it is final. */
function BlockRow({ blocks }: { blocks: ChainBlocks }) {
  const { level, head, needed } = blocks;
  const deep = level !== null && head !== null ? Math.max(0, Math.min(needed, head - level)) : 0;
  const label =
    level !== null
      ? `In block ${level.toLocaleString("en-US")}${needed ? ` · ${deep} of ${needed}` : ""}`
      : head !== null
        ? `Latest block ${head.toLocaleString("en-US")}`
        : "Waiting for the next block";
  return (
    <div className="flex items-center gap-3 font-mono text-[11px] tracking-[0.2em] text-muted-foreground">
      <span aria-hidden className="flex gap-1">
        {Array.from({ length: needed + 1 }, (_, i) => {
          const filled = level !== null && i <= deep;
          const next = level === null ? i === 0 : i === deep + 1;
          return (
            <span
              key={i}
              className={cn(
                "size-2.5 border transition-colors duration-300",
                filled ? "border-foreground bg-foreground" : "border-foreground/40",
                next && "hm-progress-current"
              )}
            />
          );
        })}
      </span>
      <span className="tabular-nums">{label}</span>
    </div>
  );
}

function RotatingLine({ pool, seed }: { pool: LinePool; seed: number }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setN((value) => value + 1), PROGRESS_LINE_MS);
    return () => clearInterval(timer);
  }, []);
  const lines = linesInOrder(pool, seed);
  const line = lines[n % lines.length];
  return (
    <p aria-hidden key={n} className="hm-loading-line min-h-5 text-sm text-muted-foreground">
      {line}
    </p>
  );
}
