"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useHydrated } from "@/hooks/useHydrated";
import { usePagePath } from "@/hooks/usePagePath";
import { useLatest } from "@/hooks/useLatest";
import type { StepDirection } from "@/lib/popup-sequence";
import { isWorkAddress } from "@/lib/media-address";
import type { PopupPage } from "./popup-address";
import { itemAtAddress, usePopupAddress, type PopupItem } from "./usePopupAddress";

/** What a popup needs to offer previous / next. */
export type PopupNav = {
  hasPrevious: boolean;
  /** An item after this one, loaded or still to load. */
  hasNext: boolean;
  /** The next item is already in the list (no page to wait for). */
  nextLoaded: boolean;
  /** Next was pressed on the last loaded item: waiting for the next page. */
  waiting: boolean;
  /** Moves that way; false when there is nothing to move to (nor a page to wait for). */
  step: (direction: StepDirection) => boolean;
};

/** The list's own paging ("Load more"), so Next can go past the items loaded so far. */
export type MorePages = {
  canLoadMore: boolean;
  isLoadingMore: boolean;
  /** The last page request failed. */
  failed: boolean;
  loadMore: () => unknown;
};

const NO_MORE: MorePages = { canLoadMore: false, isLoadingMore: false, failed: false, loadMore: () => undefined };

/** The next page starts loading this close to the end of the loaded items, so Next rarely waits. */
export const LOAD_AHEAD = 5;

/**
 * Which item a popup shows, and the way to the ones either side of it in the list on screen
 * — its order, search and filters. The one place the shown item lives, and its address with it
 * (DL1, `usePopupAddress`). The latest copy of the item is read from the list by id. `preload`
 * starts the files of the items either side downloading, so moving on rarely waits.
 *
 * `openAt` is the item an address of its own opens at (`page` is what shows under it); a return to
 * a popup's history step opens its item too. Either shows once the page has hydrated, and the list
 * loads on until it holds the item, so previous / next work there as well. `ownsAddress` says which
 * addresses are this popup's: works' by default.
 */
export function usePopupSequence<T extends PopupItem>(
  items: T[],
  {
    more = NO_MORE,
    preload,
    openAt = null,
    page = null,
    ownsAddress = isWorkAddress,
  }: {
    more?: MorePages;
    preload?: (item: T) => void;
    openAt?: T | null;
    page?: PopupPage | null;
    ownsAddress?: (path: string) => boolean;
  } = {}
) {
  const pathname = usePathname();
  const basePath = usePagePath();
  const [shown, setShown] = useState<T | null>(null);
  const [arrival, setArrival] = useState<T | null>(() => openAt ?? itemAtAddress(items, pathname));
  const [waitingAfter, setWaitingAfter] = useState<string | null>(null);
  const hydrated = useHydrated();
  const current = shown ?? (hydrated ? arrival : null);
  const preloadRef = useLatest(preload);
  const loadMoreRef = useLatest(more.loadMore);

  const index = current ? items.findIndex((item) => item.id === current.id) : -1;
  const active = index >= 0 ? items[index] : current;
  const previousItem = index > 0 ? items[index - 1] : null;
  const nextItem = index >= 0 && index + 1 < items.length ? items[index + 1] : null;

  function show(item: T | null) {
    setShown(item);
    setArrival(null);
    setWaitingAfter(null);
  }

  const address = usePopupAddress({ items, active, page, show, hydrated, pathname, basePath, ownsAddress });

  useEffect(() => {
    const load = preloadRef.current;
    if (!load) return;
    if (nextItem) load(nextItem);
    if (previousItem) load(previousItem);
  }, [nextItem, previousItem, preloadRef]);

  // Near the end of what is loaded the next page is fetched before Next is pressed; a work
  // opened at its own address loads the list on until it is in it.
  const nearEnd = index >= 0 && items.length - 1 - index < LOAD_AHEAD;
  const notInList = current !== null && index < 0;
  const shouldLoadAhead = (nearEnd || notInList) && more.canLoadMore && !more.isLoadingMore && !more.failed;
  useEffect(() => {
    if (shouldLoadAhead) void loadMoreRef.current();
  }, [shouldLoadAhead, items.length, loadMoreRef]);

  // Next was pressed on the last loaded item: move on once the next page is in, or stop
  // waiting when no page is coming (the end, a failed request, the visitor moved on).
  if (waitingAfter !== null) {
    if (waitingAfter !== active?.id || index < 0) {
      setWaitingAfter(null);
    } else if (index + 1 < items.length) {
      setShown(items[index + 1]);
      setArrival(null);
      setWaitingAfter(null);
    } else if (!more.canLoadMore || (more.failed && !more.isLoadingMore)) {
      setWaitingAfter(null);
    }
  }

  const hasPrevious = previousItem !== null;
  const nextLoaded = nextItem !== null;
  const hasNext = nextLoaded || (index >= 0 && more.canLoadMore);

  function step(direction: StepDirection): boolean {
    if (!active || index < 0) return false;
    if (direction === -1) {
      if (!previousItem) return false;
      show(previousItem);
      return true;
    }
    if (nextItem) {
      show(nextItem);
      return true;
    }
    if (!more.canLoadMore) return false;
    setWaitingAfter(active.id);
    if (!more.isLoadingMore) void more.loadMore();
    return true;
  }

  const nav: PopupNav | null = active
    ? { hasPrevious, hasNext, nextLoaded, waiting: waitingAfter !== null, step }
    : null;

  return {
    active,
    nav,
    /** Counts up when Back left the popup's address: the popup plays its close. */
    closeRequest: address.closeRequest,
    open: (item: T) => {
      show(item);
      address.open(item);
    },
    close: () => {
      show(null);
      address.leave();
    },
  };
}
