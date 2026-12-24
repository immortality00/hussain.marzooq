import { useSyncExternalStore } from "react";
import type { HistoryRow } from "@/lib/nft/history";
import { NFT_HISTORIES_PATH } from "@/lib/nft/history-cache";

// The histories the site keeps of the artworks on the NFT page, loaded once a visit after the page (one cached answer
// for all of them), so a window shows its artwork's history as it opens and reads the chain behind it.

let histories: Record<string, HistoryRow[]> = {};
let asked = false;
const listeners = new Set<() => void>();

const isRow = (row: unknown): row is HistoryRow =>
  Boolean(row) && typeof row === "object" && typeof (row as HistoryRow).event === "string" && typeof (row as HistoryRow).hash === "string";

function historiesOf(data: unknown): Record<string, HistoryRow[]> {
  const byId = data && typeof data === "object" ? (data as { histories?: unknown }).histories : null;
  if (!byId || typeof byId !== "object") return {};
  return Object.fromEntries(Object.entries(byId).filter((entry): entry is [string, HistoryRow[]] => Array.isArray(entry[1]) && entry[1].every(isRow)));
}

/** Loads them once; a failure leaves each window to its own read of the chain. */
export function loadKeptHistories() {
  if (asked) return;
  asked = true;
  void fetch(NFT_HISTORIES_PATH)
    .then((response) => (response.ok ? response.json() : null))
    .then((data: unknown) => {
      histories = historiesOf(data);
      listeners.forEach((listener) => listener());
    })
    .catch(() => undefined);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** An artwork's kept history, by its id; null when none is (or not loaded yet). */
export const useKeptHistory = (id: string) => useSyncExternalStore(subscribe, () => histories[id] ?? null, () => null);
