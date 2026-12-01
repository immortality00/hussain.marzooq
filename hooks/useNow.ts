"use client";

import { useSyncExternalStore } from "react";

// The time, to the second, for what changes with it on screen (a countdown, a sale that starts or ends while
// it's open). One ticker for the page, running only while something reads it. Null on the server and before
// hydration, so no page renders a time that would disagree with the browser's.

const listeners = new Set<() => void>();
let ticker: ReturnType<typeof setInterval> | null = null;

function subscribe(listener: () => void) {
  listeners.add(listener);
  ticker ??= setInterval(() => listeners.forEach((each) => each()), 1000);
  return () => {
    listeners.delete(listener);
    if (!listeners.size && ticker) {
      clearInterval(ticker);
      ticker = null;
    }
  };
}

const snapshot = () => Math.floor(Date.now() / 1000) * 1000;

export function useNow(): number | null {
  return useSyncExternalStore(subscribe, snapshot, () => null);
}
