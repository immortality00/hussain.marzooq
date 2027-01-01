"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import type { TagLinks } from "@/components/media/types";
import { useModalNavbarLock } from "@/components/media/useModalNavbarLock";
import { usePopupSequence } from "@/components/shared/popup-sequence/usePopupSequence";
import type { PopupPage } from "@/components/shared/popup-sequence/popup-address";
import { NFT_POPUP_IMAGE_SIZES, preloadPopupImage } from "@/lib/client/preload-popup-image";
import NftCard from "./NftCard";
import NftFilters, { type StatusFilter } from "./NftFilters";
import NftModal from "./NftModal";
import { NoResults } from "@/components/shared/NoResults";
import { displayStatus, statusGroup } from "./lib";
import { CollectProvider } from "./collect/CollectProvider";
import { CartWindow } from "./collect/cart/CartWindow";
import { CollectorOffersButton } from "./collect/offer/CollectorOffers";
import { OfferWindow } from "./collect/offer/OfferWindow";
import { ResaleWindow } from "./collect/resale/ResaleWindow";
import { newerItem } from "./collect/terms";
import { loadKeptHistories } from "@/lib/client/nft-histories";
import { useDebouncedSearch } from "@/hooks/useDebouncedSearch";
import { useEntryMemory } from "@/hooks/useEntryMemory";

const EAGER_GRID_IMAGE_COUNT = 3;

function preloadNftPopup(item: PublicNftItem) {
  preloadPopupImage(item.mediaType === "video" ? null : item.mediaUrl, NFT_POPUP_IMAGE_SIZES);
}

export default function NftCollection({
  items,
  tagLinks,
  openWork = null,
  page = null,
}: {
  items: PublicNftItem[];
  tagLinks?: TagLinks;
  /** An artwork's own page: the artwork open over the collection (`page`). */
  openWork?: PublicNftItem | null;
  page?: PopupPage | null;
}) {
  const { restored, remember } = useEntryMemory<{ query: string; status: StatusFilter }>("nft-collection");
  const search = useDebouncedSearch(restored?.query);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(restored?.status ?? "");

  useEffect(
    () => remember({ query: search.text, status: statusFilter }),
    [remember, search.text, statusFilter],
  );

  // An artwork read fresh from the chain (before or after a purchase) replaces the page's copy, until a newer
  // copy of the page has newer facts.
  const [fresh, setFresh] = useState<Record<string, PublicNftItem>>({});
  const keepFresh = useCallback((item: PublicNftItem) => setFresh((all) => ({ ...all, [item.id]: item })), []);
  const current = useMemo(() => items.map((item) => (fresh[item.id] ? newerItem(item, fresh[item.id]) : item)), [items, fresh]);

  // Its artworks' histories, before any window opens.
  const minted = items.some((item) => item.token);
  useEffect(() => {
    if (minted) loadKeptHistories();
  }, [minted]);

  const query = search.query;
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();

    return current.filter((item) => {
      const matchesQuery = q
        ? `${item.title} ${item.description ?? ""} ${item.tags.map((slug) => tagLinks?.names?.[slug] ?? slug).join(" ")} ${item.people.map((person) => person.name).join(" ")}`
            .toLowerCase()
            .includes(q)
        : true;

      const shownStatus = displayStatus(item);
      const matchesStatus = statusFilter ? statusGroup(shownStatus) === statusFilter : true;

      return matchesQuery && matchesStatus;
    });
  }, [current, query, statusFilter, tagLinks]);
  const popup = usePopupSequence(filtered, { preload: preloadNftPopup, openAt: openWork, page });

  useModalNavbarLock(Boolean(popup.active));

  return (
    // The page's purchases, its cart and its connected collector: shared by the cards, the window and the search bar.
    <CollectProvider onFresh={keepFresh}>
      <div className="mt-10 space-y-6">
        <NftFilters
          query={search.text}
          setQuery={search.setText}
          clearQuery={search.clear}
          statusFilter={statusFilter}
          setStatusFilter={setStatusFilter}
          wallet={current.some((item) => item.token?.collectHere)}
          offers={<CollectorOffersButton items={current} />}
        />

        {filtered.length === 0 ? (
          <NoResults>No NFT items match these filters.</NoResults>
        ) : (
          <section className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            {filtered.map((item, index) => (
              <NftCard
                key={item.id}
                item={item}
                onOpen={popup.open}
                loadImageEagerly={index < EAGER_GRID_IMAGE_COUNT}
              />
            ))}
          </section>
        )}

        {popup.active ? (
          <NftModal
            item={popup.active}
            nav={popup.nav}
            onClose={popup.close}
            closeRequest={popup.closeRequest}
            tagLinks={tagLinks}
          />
        ) : null}
        <CartWindow items={current} />
        <ResaleWindow items={current} />
        <OfferWindow items={current} />
      </div>
    </CollectProvider>
  );
}
