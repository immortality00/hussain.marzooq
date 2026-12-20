"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { encodeMediaCursor, PUBLIC_MEDIA_PAGE_SIZE } from "@/lib/media-cursor";
import { useDebouncedSearch } from "@/hooks/useDebouncedSearch";
import { useEntryMemory } from "@/hooks/useEntryMemory";
import type { MediaItem } from "./types";

type PublicMediaSearchMode = "image" | "video";

type PublicMediaResponse = {
  items?: MediaItem[];
  nextCursor?: string | null;
  error?: string;
};

// What a visit to the page had, put back on a return: the search words, the chip, the
// results loaded so far (with "Load more" pages) and which search those results answer.
type MediaSearchMemory = {
  query: string;
  activeTag: string;
  items: MediaItem[];
  nextCursor: string | null;
  browseHasMore: boolean;
  resultsFor: string;
};

const SEARCH_LIMIT = 60;
// The Cylinder and Scroll views load the rest of the list in the background: one request
// for up to 300 when browsing (the route keeps a search at 60 and the cursor goes on).
const LOAD_ALL_LIMIT = 300;
// The results on screen are the page's own list (browsing), not a search's.
const BROWSE_RESULTS = "";

function searchKey(query: string, tag: string) {
  return `${query}\u0000${tag}`;
}

function buildSearchUrl({
  category,
  mode,
  query,
  tag,
  cursor,
  limit = SEARCH_LIMIT,
}: {
  category: string;
  mode: PublicMediaSearchMode;
  query: string;
  tag: string;
  cursor?: string | null;
  limit?: number;
}) {
  const params = new URLSearchParams();
  params.set("category", category);
  params.set("mode", mode);
  params.set("limit", String(limit));

  const cleanQuery = query.trim();
  const cleanTag = tag.trim();

  if (cleanQuery) params.set("q", cleanQuery);
  if (cleanTag) params.set("tag", cleanTag);
  if (cursor) params.set("cursor", cursor);

  return `/api/media/list-public?${params.toString()}`;
}

function localFilterItems(items: MediaItem[], queryValue: string, tagValue: string) {
  const query = queryValue.trim().toLowerCase();

  return items.filter((m) => {
    const text = `${m.title} ${m.description ?? ""} ${m.location ?? ""} ${m.event ?? ""} ${(m.tags ?? []).join(" ")} ${(m.people ?? []).map((person) => person.name).join(" ")}`.toLowerCase();

    const matchesQuery = query ? text.includes(query) : true;
    const matchesTag = tagValue ? m.tags.includes(tagValue) : true;

    return matchesQuery && matchesTag;
  });
}

export function useMediaSearch({
  items,
  mediaMode = "image",
  searchCategory,
  lockedTag,
  loadAll = false,
}: {
  items: MediaItem[];
  mediaMode?: PublicMediaSearchMode;
  searchCategory?: string;
  lockedTag?: string;
  /** Keep fetching pages in the background until every match is loaded (Cylinder, Scroll). */
  loadAll?: boolean;
}) {
  const { restored, remember } = useEntryMemory<MediaSearchMemory>("media-search");
  const search = useDebouncedSearch(restored?.query);
  const [activeTag, setActiveTag] = useState<string>(restored?.activeTag ?? "");
  const [remoteItems, setRemoteItems] = useState<MediaItem[]>(restored?.items ?? items);
  const [nextCursor, setNextCursor] = useState<string | null>(restored?.nextCursor ?? null);
  const [browseHasMore, setBrowseHasMore] = useState(
    restored?.browseHasMore ?? items.length >= PUBLIC_MEDIA_PAGE_SIZE
  );
  const [resultsFor, setResultsFor] = useState(restored?.resultsFor ?? BROWSE_RESULTS);
  const [isSearching, setIsSearching] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [searchError, setSearchError] = useState("");

  const requestIdRef = useRef(0);
  // A page request in flight; state alone can't stop a second call made before it re-renders.
  const loadingMoreRef = useRef(false);
  const hasDbSearch = Boolean(searchCategory);
  // The words searched are the box's, 500 ms after the last keystroke.
  const q = search.query;
  const cleanQuery = q.trim();
  const cleanTag = activeTag.trim();
  const cleanLockedTag = (lockedTag ?? "").trim();
  const hasActiveSearch = Boolean(cleanQuery || cleanTag);
  // On a tag subpage the items are already server-filtered to lockedTag; every
  // user-initiated search must stay scoped to it, so it's the tag sent to the
  // API when the user hasn't picked a chip.
  const effectiveTag = cleanTag || cleanLockedTag;
  const browsing = hasDbSearch && !hasActiveSearch;
  const [synced, setSynced] = useState({ items, browsing });

  if (synced.items !== items || synced.browsing !== browsing) {
    setSynced({ items, browsing });
    if (synced.items !== items || browsing) {
      setRemoteItems(items);
      setNextCursor(null);
      setBrowseHasMore(items.length >= PUBLIC_MEDIA_PAGE_SIZE);
      setResultsFor(BROWSE_RESULTS);
    }
    if (browsing) {
      setIsSearching(false);
      setSearchError("");
    }
  }

  useEffect(() => {
    if (!hasDbSearch || !searchCategory) return;

    if (!hasActiveSearch) {
      requestIdRef.current += 1;
      return;
    }

    // These results are already on screen: the search just finished, or the page came
    // back from Back with them.
    const key = searchKey(cleanQuery, effectiveTag);
    if (resultsFor === key) return;

    const controller = new AbortController();
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;

    async function runSearch() {
      setIsSearching(true);
      setSearchError("");

      try {
        const res = await fetch(
          buildSearchUrl({
            category: searchCategory as string,
            mode: mediaMode,
            query: cleanQuery,
            tag: effectiveTag,
          }),
          { cache: "no-store", signal: controller.signal }
        );

        const data = (await res.json().catch(() => null)) as PublicMediaResponse | null;
        if (!res.ok || !data || !Array.isArray(data.items)) {
          throw new Error(data?.error ?? "Search failed.");
        }

        if (requestIdRef.current !== requestId) return;

        setRemoteItems(data.items);
        setNextCursor(data.nextCursor ?? null);
        setResultsFor(key);
      } catch (error) {
        if (controller.signal.aborted) return;
        if (requestIdRef.current !== requestId) return;

        setSearchError(error instanceof Error ? error.message : "Search failed.");
      } finally {
        if (!controller.signal.aborted && requestIdRef.current === requestId) {
          setIsSearching(false);
        }
      }
    }

    // The 500 ms wait already happened in useDebouncedSearch; this only leaves the effect.
    const timer = window.setTimeout(() => {
      void runSearch();
    }, 0);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    cleanQuery,
    cleanTag,
    effectiveTag,
    hasActiveSearch,
    hasDbSearch,
    items,
    mediaMode,
    resultsFor,
    searchCategory,
  ]);

  useEffect(
    () =>
      remember({
        query: search.text,
        activeTag,
        items: remoteItems,
        nextCursor,
        browseHasMore,
        resultsFor,
      }),
    [remember, search.text, activeTag, remoteItems, nextCursor, browseHasMore, resultsFor]
  );

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const it of remoteItems) {
      for (const t of it.tags) set.add(t);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [remoteItems]);

  const displayedItems = useMemo(() => {
    if (hasDbSearch && hasActiveSearch) return remoteItems;
    return localFilterItems(remoteItems, q, activeTag);
  }, [activeTag, hasActiveSearch, hasDbSearch, q, remoteItems]);

  // The same cursor path feeds both modes: an active search paginates the
  // server-filtered results; browsing paginates the recent-media pool by
  // building the next cursor from the last loaded item.
  const canLoadMore = hasDbSearch && (hasActiveSearch ? Boolean(nextCursor) : browseHasMore);

  async function loadMore() {
    if (!hasDbSearch || !searchCategory || isLoadingMore || loadingMoreRef.current || !canLoadMore) return;

    let cursor: string | null;
    if (hasActiveSearch) {
      cursor = nextCursor;
    } else {
      const last = remoteItems[remoteItems.length - 1];
      cursor = last?.createdAt
        ? encodeMediaCursor({ createdAt: last.createdAt, id: last.id })
        : null;
      if (!cursor) {
        setBrowseHasMore(false);
        return;
      }
    }

    loadingMoreRef.current = true;
    setIsLoadingMore(true);
    setSearchError("");

    try {
      const res = await fetch(
        buildSearchUrl({
          category: searchCategory,
          mode: mediaMode,
          query: cleanQuery,
          tag: effectiveTag,
          cursor,
          limit: loadAll ? LOAD_ALL_LIMIT : SEARCH_LIMIT,
        }),
        { cache: "no-store" }
      );

      const data = (await res.json().catch(() => null)) as PublicMediaResponse | null;
      if (!res.ok || !data || !Array.isArray(data.items)) {
        throw new Error(data?.error ?? "Could not load more media.");
      }

      setRemoteItems((prev) => {
        const seen = new Set(prev.map((item) => item.id));
        const fresh = data.items!.filter((item) => !seen.has(item.id));
        return [...prev, ...fresh];
      });

      if (hasActiveSearch) setNextCursor(data.nextCursor ?? null);
      else setBrowseHasMore(Boolean(data.nextCursor));
    } catch (error) {
      setSearchError(error instanceof Error ? error.message : "Could not load more media.");
    } finally {
      loadingMoreRef.current = false;
      setIsLoadingMore(false);
    }
  }

  // One page at a time, each starting when the last has landed; stops at the end
  // of the list or on an error (the Grid's "Load more" still shows that error).
  const wantsNextPage = loadAll && canLoadMore && !isLoadingMore && !isSearching && !searchError;
  useEffect(() => {
    if (!wantsNextPage) return;
    const timer = window.setTimeout(() => void loadMore(), 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- loadMore is rebuilt every render; the flags decide
  }, [wantsNextPage, remoteItems.length]);

  return {
    q: search.text,
    setQ: search.setText,
    clearQ: search.clear,
    activeTag,
    setActiveTag,
    allTags,
    displayedItems,
    isSearching,
    searchError,
    nextCursor,
    isLoadingMore,
    hasDbSearch,
    hasActiveSearch,
    canLoadMore,
    loadMore,
  };
}
