"use client";

import MediaCardGrid from "@/components/media/MediaCardGrid";
import { ModalPortal } from "@/components/shared/ModalPortal";
import { Button } from "@/components/shared/Button";
import type { MediaItem } from "@/components/media/types";
import type { ExhibitionCity } from "@/lib/server/public-media";
import { useCloseRequest } from "@/components/shared/popup-sequence/useCloseRequest";
import { placeOf } from "@/lib/exhibition-address";

export function ExhibitionCityModal({
  city,
  onSelectItem,
  onClose,
  closeOnEscape = true,
  closeRequest = 0,
}: {
  city: ExhibitionCity;
  onSelectItem: (item: MediaItem) => void;
  onClose: () => void;
  /** Off while a work is open over it, so Escape closes only the work. */
  closeOnEscape?: boolean;
  /** Counts up when Back left the city's address (DL1): close. */
  closeRequest?: number;
}) {
  const place = placeOf(city);
  useCloseRequest(closeRequest, onClose);

  return (
    <ModalPortal
      onClose={onClose}
      closeOnEscape={closeOnEscape}
      label={`Exhibited works in ${place}`}
      className="fixed inset-0 z-[120] flex items-start justify-center overflow-y-auto bg-black/70 p-4"
    >
      <div
        className="mx-auto flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-[2rem] border bg-background shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b bg-background/80 p-4 backdrop-blur">
          <div className="min-w-0">
            <div className="text-lg font-semibold wrap-anywhere">{place}</div>
            <div className="mt-1 font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground tabular-nums">
              {city.works.length} exhibited {city.works.length === 1 ? "work" : "works"}
            </div>
          </div>
          <Button onClick={onClose}>Close</Button>
        </div>

        <div className="min-h-0 overflow-y-auto p-5" data-lenis-prevent>
          <MediaCardGrid items={city.works} onSelect={onSelectItem} />
        </div>
      </div>
    </ModalPortal>
  );
}
