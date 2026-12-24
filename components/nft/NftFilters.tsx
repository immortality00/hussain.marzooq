"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Search, X } from "lucide-react";
import { SearchInput } from "@/components/search/SearchInput";
import { ChipScroller } from "@/components/shared/ChipScroller";
import { StickyToolbar } from "@/components/shared/StickyToolbar";
import { chipClasses } from "@/components/shared/chip-classes";
import { CollectorButton, CollectorError } from "./collect/CollectorButton";
import { CartButton } from "./collect/cart/CartButton";

export type StatusFilter = "" | "available" | "sold" | "coming-soon";

const TABS: { value: StatusFilter; label: string }[] = [
  { value: "", label: "All" },
  { value: "available", label: "Available" },
  { value: "sold", label: "Sold" },
  { value: "coming-soon", label: "Coming soon" },
];

export default function NftFilters({
  query,
  setQuery,
  clearQuery,
  statusFilter,
  setStatusFilter,
  wallet = false,
  offers = null,
}: {
  query: string;
  setQuery: (value: string) => void;
  clearQuery: () => void;
  statusFilter: StatusFilter;
  setStatusFilter: (value: StatusFilter) => void;
  /** The page has artworks minted here: Connect wallet shows, and the cart once it holds one. */
  wallet?: boolean;
  /** The connected wallet's offers, beside the cart. */
  offers?: ReactNode;
}) {
  // A search brought back by Back opens with its words, without taking the focus.
  const [searchOpen, setSearchOpen] = useState(query !== "");
  const focusOnOpen = useRef(false);
  const searchRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!searchOpen || !focusOnOpen.current) return;
    focusOnOpen.current = false;
    searchRef.current?.querySelector("input")?.focus();
  }, [searchOpen]);

  return (
    <StickyToolbar>
      <section className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <ChipScroller className="min-w-0" role="tablist" aria-label="Filter by status">
          {TABS.map((tab) => {
            const active = statusFilter === tab.value;
            return (
              <button
                key={tab.label}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStatusFilter(tab.value)}
                className={chipClasses(active, "shrink-0 whitespace-nowrap")}
              >
                {tab.label}
              </button>
            );
          })}
        </ChipScroller>

        <div className="flex flex-wrap items-center gap-2">
          {searchOpen ? (
            <div ref={searchRef} className="flex items-center gap-2">
              <SearchInput
                value={query}
                onValueChange={setQuery}
                placeholder="Search title or tags..."
                showClear={false}
                wrapperClassName="contents"
                inputClassName="pr-4"
              />
              <button
                type="button"
                aria-label="Clear and close search"
                onClick={() => {
                  clearQuery();
                  setSearchOpen(false);
                }}
                className={chipClasses()}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              aria-label="Search NFTs"
              onClick={() => {
                focusOnOpen.current = true;
                setSearchOpen(true);
              }}
              className={chipClasses(false, "gap-2")}
            >
              <Search className="h-4 w-4" />
              Search
            </button>
          )}
          {wallet ? (
            <>
              <CollectorButton />
              {offers}
              <CartButton />
            </>
          ) : null}
        </div>
      </section>
      {wallet ? <CollectorError /> : null}
    </StickyToolbar>
  );
}
