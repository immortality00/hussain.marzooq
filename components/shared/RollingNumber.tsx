"use client";

import { useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { prefersReducedMotion } from "@/lib/reduced-motion";
import { cellOffset, digitCell, rollKeyframes, rollPlan, ROLL_MS } from "@/lib/rolling-number";

// A blank cell, then 0–9 twice: a count going up rolls past 9 into the second run (lib/rolling-number.ts).
const STRIP = [" ", ...Array.from({ length: 20 }, (_, i) => String(i % 10))];

/**
 * A count that rolls to its new value (reel 03, "Roll, don't jump"): each changed digit rolls, the ones first,
 * 100 ms apart, and settles with a slight overshoot. Never on its first render, and at once under reduced
 * motion. Only `translate` (and a new column's fade-in) moves. Screen readers read the plain number.
 */
export function RollingNumber({ value, className }: { value: number; className?: string }) {
  const previous = useRef<number | null>(null);
  const strips = useRef(new Map<number, HTMLSpanElement>());
  const digits = String(Math.max(0, Math.trunc(value))).split("").map(Number);

  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = value;
    if (from === null || from === value || prefersReducedMotion()) return;
    const plan = rollPlan(from, value);
    plan.forEach((column, index) => {
      const strip = strips.current.get(plan.length - 1 - index);
      if (!column.roll || !strip || typeof strip.animate !== "function") return;
      // A new value mid-roll: the old roll lands at once, the new one starts from there.
      strip.getAnimations().forEach((running) => running.finish());
      strip.animate(rollKeyframes(column.roll), { duration: ROLL_MS, delay: column.roll.delayMs, fill: "backwards" });
    });
  }, [value]);

  return (
    <span className={cn("inline-flex align-top tabular-nums", className)}>
      <span className="sr-only">{value}</span>
      <span aria-hidden="true" className="inline-flex">
        {digits.map((digit, index) => {
          // Keyed by place (ones, tens…), so a column keeps its strip when the number gains a digit.
          const place = digits.length - 1 - index;
          return (
            <span key={place} className="relative inline-block h-[1lh] overflow-hidden">
              <span
                ref={(element) => {
                  if (element) strips.current.set(place, element);
                  else strips.current.delete(place);
                }}
                className="flex flex-col"
                style={{ translate: `0 ${cellOffset(digitCell(digit))}` }}
              >
                {/* Drawn by CSS, so the page's text (and a copy of it) holds only the number itself. */}
                {STRIP.map((glyph, cell) => (
                  <span key={cell} data-glyph={glyph} className="block h-[1lh] before:content-[attr(data-glyph)]" />
                ))}
              </span>
            </span>
          );
        })}
      </span>
    </span>
  );
}
