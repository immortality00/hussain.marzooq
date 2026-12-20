"use client";

import { useEffect, useMemo } from "react";
import SmartImage from "@/components/shared/SmartImage";
import { SearchInput } from "@/components/search/SearchInput";
import { NoResults } from "@/components/shared/NoResults";
import { StickyToolbar } from "@/components/shared/StickyToolbar";
import type { PublicPersonIndexItem } from "@/lib/server/public-people";
import { Button } from "@/components/shared/Button";
import { useDebouncedSearch } from "@/hooks/useDebouncedSearch";
import { useEntryMemory } from "@/hooks/useEntryMemory";

export default function PeopleIndex({ items }: { items: PublicPersonIndexItem[] }) {
  const { restored, remember } = useEntryMemory<{ query: string }>("people-index");
  const search = useDebouncedSearch(restored?.query);

  useEffect(() => remember({ query: search.text }), [remember, search.text]);

  const filtered = useMemo(() => {
    const q = search.query.trim().toLowerCase();
    if (!q) return items;

    return items.filter((item) => {
      const text = `${item.name} ${item.bio ?? ""}`.toLowerCase();
      return text.includes(q);
    });
  }, [items, search.query]);

  return (
    <div className="mt-10 space-y-6">
      <StickyToolbar>
        <SearchInput
          value={search.text}
          onValueChange={search.setText}
          onClear={search.clear}
          placeholder="Search people..."
          resultText={`${filtered.length} result${filtered.length === 1 ? "" : "s"}`}
        />
      </StickyToolbar>

      {filtered.length === 0 ? (
        <NoResults>No people match this search.</NoResults>
      ) : (
        <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((item) => (
            <article key={item.id} className="rounded-[2rem] border bg-background/60 p-4">
              <div className="flex flex-col items-center text-center">
                <div className="relative h-20 w-20 overflow-hidden rounded-full border bg-muted">
                  {item.avatarUrl || item.featuredImage ? (
                    <SmartImage
                      src={item.avatarUrl || item.featuredImage || ""}
                      alt={item.name}
                      fill
                      className="object-cover"
                      sizes="80px"
                    />
                  ) : null}
                </div>

                <h2 className="mt-3 text-lg font-semibold tracking-tight">{item.name}</h2>

                {item.bio ? (
                  <p className="mt-2 line-clamp-2 text-xs leading-5 text-muted-foreground">
                    {item.bio}
                  </p>
                ) : null}

                <div className="mt-4 flex w-full gap-2">
                  <div className="min-w-0 flex-1 rounded-2xl border px-3 py-2 text-center">
                    <div className="text-base font-semibold">{item.photoCount}</div>
                    <div className="mt-1 font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
                      photos
                    </div>
                  </div>

                  <div className="min-w-0 flex-1 rounded-2xl border px-3 py-2 text-center">
                    <div className="text-base font-semibold">{item.videoCount}</div>
                    <div className="mt-1 font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
                      videos
                    </div>
                  </div>
                </div>

                <div className="mt-4 w-full">
                  {/* No background loading: the tap fetches the profile either way, and
                      a page of cards sent ~40 requests to the server per visit. */}
                  <Button
                    variant="solid"
                    href={`/people/${item.slug}`}
                    prefetch={false}
                    className="w-full justify-center"
                  >
                    Open profile
                  </Button>
                </div>
              </div>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}