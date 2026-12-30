"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import MediaLightbox from "@/components/media/MediaLightbox";
import { LoadingScreen } from "@/components/shared/LoadingScreen";
import { WithoutCrash } from "@/components/shared/WithoutCrash";
import type { MediaItem, TagLinks } from "@/components/media/types";
import { useModalNavbarLock } from "@/components/media/useModalNavbarLock";
import { usePopupSequence } from "@/components/shared/popup-sequence/usePopupSequence";
import { preloadMediaPopup } from "@/lib/client/preload-popup-image";
import { exhibitionTitle, isExhibitionAddress } from "@/lib/exhibition-address";
import type { ExhibitionCity } from "@/lib/server/public-media";
import { cn } from "@/lib/utils";
import { ExhibitionCityIndex } from "./exhibition/ExhibitionCityIndex";
import { ExhibitionCityModal } from "./exhibition/ExhibitionCityModal";

const GLOBE_HEIGHT = "min-h-[380px] sm:min-h-[560px]";
const NO_WORKS: MediaItem[] = [];

const ExhibitionGlobe = dynamic(() => import("./exhibition/ExhibitionGlobe"), {
  ssr: false,
  loading: () => <LoadingScreen className={GLOBE_HEIGHT} />,
});

/**
 * The exhibition globe. A city's window has its own address (/exhibition/<city>, DL1), and a work
 * opened in it is a step over the city's, so Back closes them one at a time and a return to the
 * work's step opens both again. `openCity` is the city an exhibition's own address opens at.
 */
export function HomeExhibitionGlobe({
  cities,
  tagLinks,
  openCity: openedAt = null,
  homeTitle,
}: {
  cities: ExhibitionCity[];
  tagLinks?: TagLinks;
  openCity?: ExhibitionCity | null;
  homeTitle: string;
}) {
  const sectionRef = useRef<HTMLElement>(null);
  const [inView, setInView] = useState(false);
  // The globe needs 3D graphics; without them the cities stand on their own.
  const [flat, setFlat] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const places = useMemo(
    () => cities.map((city) => ({ ...city, id: city.locationId, title: exhibitionTitle(city) })),
    [cities]
  );
  const cityPopup = usePopupSequence(places, {
    openAt: places.find((place) => place.locationId === openedAt?.locationId) ?? null,
    page: { path: "/", title: homeTitle },
    ownsAddress: isExhibitionAddress,
  });
  const openCity = cityPopup.active;
  const popup = usePopupSequence<MediaItem>(openCity?.works ?? NO_WORKS, { preload: preloadMediaPopup });

  useModalNavbarLock(Boolean(openCity || popup.active));

  useEffect(() => {
    const node = sectionRef.current;
    if (!node || inView) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          io.disconnect();
        }
      },
      { rootMargin: "200px" }
    );
    io.observe(node);
    return () => io.disconnect();
  }, [inView]);

  if (cities.length === 0) return null;

  const openPlace = (city: ExhibitionCity) => {
    const place = places.find((candidate) => candidate.locationId === city.locationId);
    if (place) cityPopup.open(place);
  };

  return (
    <section
      ref={sectionRef}
      id="exhibitions"
      className="section-shell scroll-mt-24 border-t border-border pt-12 sm:pt-16"
    >
      <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Where the work has shown</h2>

      <div className={cn("mt-8 grid grid-cols-1 gap-8", !flat && "lg:grid-cols-[minmax(150px,180px)_1fr] lg:items-center")}>
        <div className="order-2 lg:order-1">
          <ExhibitionCityIndex
            cities={cities}
            hoveredId={hoveredId}
            onHover={setHoveredId}
            onSelect={openPlace}
          />
        </div>

        {flat ? null : (
          <div className={`order-1 lg:order-2 ${GLOBE_HEIGHT}`}>
            {inView ? (
              <WithoutCrash onFail={() => setFlat(true)}>
                <ExhibitionGlobe
                  cities={cities}
                  hoveredId={hoveredId}
                  onHover={setHoveredId}
                  onSelect={openPlace}
                />
              </WithoutCrash>
            ) : (
              <LoadingScreen className={GLOBE_HEIGHT} />
            )}
          </div>
        )}
      </div>

      {openCity ? (
        <ExhibitionCityModal
          city={openCity}
          onSelectItem={popup.open}
          onClose={cityPopup.close}
          closeRequest={cityPopup.closeRequest}
          closeOnEscape={!popup.active}
        />
      ) : null}

      {popup.active ? (
        <MediaLightbox
          active={popup.active}
          nav={popup.nav}
          onClose={popup.close}
          closeRequest={popup.closeRequest}
          tagLinks={tagLinks}
        />
      ) : null}
    </section>
  );
}
