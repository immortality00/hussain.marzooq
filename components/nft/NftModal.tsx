"use client";

import { useRef, useState } from "react";
import SmartImage from "@/components/shared/SmartImage";
import Link from "next/link";
import { ModalPortal } from "@/components/shared/ModalPortal";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import type { TagLinks } from "@/components/media/types";
import { buildInquiryHref, displayStatus, editionLabel, inSecondary, nftAction } from "./lib";
import { ExitFullScreen, FullScreenLink } from "./FullScreen";
import { LiveArtwork } from "./LiveArtwork";
import { NftDetails } from "./NftDetails";
import { CollectFooter } from "./collect/CollectFooter";
import { useCollect } from "./collect/CollectProvider";
import { useArtworkActivity, withListings } from "./collect/useArtworkActivity";
import { NftStatusBadge } from "./NftStatusBadge";
import { NftOwnedOnArtwork } from "./collect/NftOwnedOnArtwork";
import { useArtworkCorner } from "./useArtworkCorner";
import { useFullScreen } from "./useFullScreen";
import { Button, buttonClasses } from "@/components/shared/Button";
import { NFT_POPUP_IMAGE_SIZES } from "@/lib/client/preload-popup-image";
import { cn } from "@/lib/utils";
import { useCardExpand } from "@/components/shared/expand/useCardExpand";
import { cardTriggerOf } from "@/lib/client/expand-origin";
import { PopupStepButtons } from "@/components/shared/popup-sequence/PopupStepButtons";
import { usePopupStepper } from "@/components/shared/popup-sequence/usePopupStepper";
import type { PopupNav } from "@/components/shared/popup-sequence/usePopupSequence";
import { useCloseRequest } from "@/components/shared/popup-sequence/useCloseRequest";
import { WorkLinkButton } from "@/components/shared/popup-sequence/WorkLinkButton";

function NftMedia({ item }: { item: PublicNftItem }) {
  if (!item.mediaUrl) {
    return <div className="flex h-full items-center justify-center text-sm text-white/70">No media</div>;
  }
  if (item.mediaType === "video") {
    return (
      <video
        key={item.id}
        className="h-full w-full object-contain"
        controls
        preload="metadata"
        playsInline
        src={item.mediaUrl}
      />
    );
  }
  return (
    <div className="relative h-full w-full">
      <SmartImage
        src={item.mediaUrl}
        alt={item.title}
        fill
        className="object-contain"
        sizes={NFT_POPUP_IMAGE_SIZES}
        preload
      />
    </div>
  );
}

export default function NftModal({
  item,
  onClose,
  tagLinks,
  nav = null,
  closeRequest = 0,
}: {
  item: PublicNftItem;
  onClose: () => void;
  tagLinks?: TagLinks;
  /** Previous / next through the collection as filtered. */
  nav?: PopupNav | null;
  /** Counts up when Back left the artwork's address: close as Close does. */
  closeRequest?: number;
}) {
  const action = nftAction(item);
  const shownStatus = displayStatus(item);
  // Its history, collectors' listings and offers, for the side panel, the footer and the badge.
  const activity = useArtworkActivity(item);
  const shown = withListings(item, activity);
  const secondary = inSecondary(shownStatus, Boolean(shown.token?.resale));
  const { panelRef, requestClose, retarget } = useCardExpand<HTMLDivElement>(onClose);
  useCloseRequest(closeRequest, requestClose);
  const frameRef = useRef<HTMLDivElement>(null);
  // An interactive artwork fills the screen where it plays, over the rest of the window.
  const fullPath = item.play && item.href ? `${item.href}/play` : null;
  const { full, enter, exit } = useFullScreen(fullPath, frameRef);
  const { areaRef, surfaceRef, step } = usePopupStepper({ itemId: item.id, nav: full ? null : nav, retarget });
  // The interactive artwork that plays now: it fills the frame, where its cover sat inside it.
  const [playing, setPlaying] = useState<string | null>(null);
  useArtworkCorner(frameRef, playing === item.id);
  const cart = useCollect()?.cart;
  // The cart opens over the page: the window closes into its card first.
  const viewCart = () => {
    requestClose();
    cart?.openWindow();
  };

  return (
    <ModalPortal
      onClose={requestClose}
      label={item.title || "NFT detail"}
      closeOnEscape={!full}
      returnFocusTo={() => cardTriggerOf(item.id)}
      className="fixed inset-0 z-[120] flex items-start justify-center overflow-y-auto bg-black/70 p-4"
    >
      <div
        ref={panelRef}
        className="mx-auto flex h-[min(82vh+5rem,100dvh-2rem)] w-full max-w-6xl flex-col overflow-hidden rounded-[2rem] border bg-background shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b p-4">
          <div className="min-w-0" aria-live="polite" aria-atomic="true">
            <div className="text-lg font-semibold wrap-anywhere">{item.title}</div>
            <div className="mt-1 text-xs text-muted-foreground">{editionLabel(item)}</div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <WorkLinkButton href={item.href} title={item.title} />
            <Button data-autofocus onClick={requestClose}>
              Close
            </Button>
          </div>
        </div>

        {/* On a phone the picture and the details scroll as one, and the panel's buttons stay in sight under them; side by side,
            the details scroll alone. */}
        <div className="flex min-h-0 flex-1 flex-col beside:grid beside:grid-cols-[1.1fr_0.9fr] beside:grid-rows-[minmax(0,1fr)_minmax(0,auto)]">
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain beside:contents" data-lenis-prevent>
            {/* Never so tall that the details under it don't show. */}
            <div
              ref={areaRef}
              data-popup-swipe
              className="relative h-[clamp(10rem,100%-3rem,45vh)] touch-pan-y touch-pinch-zoom overflow-hidden bg-black/5 p-4 beside:row-span-2 beside:h-auto"
            >
              <div ref={surfaceRef} className="h-full w-full">
                <div
                  ref={frameRef}
                  data-expand-target
                  className={cn("overflow-hidden bg-black", full ? "fixed inset-0 z-50" : "relative h-full w-full rounded-[2rem] border")}
                >
                  <NftMedia item={item} />
                  {item.play ? <LiveArtwork key={item.id} src={item.play} title={item.title} onShown={() => setPlaying(item.id)} /> : null}
                  {full ? (
                    <ExitFullScreen onExit={exit} />
                  ) : (
                    <>
                      {/* The status on the left, "You own" on the right; on an artwork too narrow for both, one under the other. */}
                      <div className="pointer-events-none absolute top-[calc(var(--art-top,0px)_+_1rem)] right-[calc(var(--art-right,0px)_+_1rem)] left-[calc(var(--art-left,0px)_+_1rem)] flex flex-wrap items-start justify-between gap-2 *:shrink-0">
                        <NftStatusBadge status={shownStatus} withSold secondary={secondary} />
                        {item.token ? <NftOwnedOnArtwork item={item} long /> : null}
                      </div>
                      {fullPath ? <FullScreenLink href={fullPath} onEnter={enter} /> : null}
                    </>
                  )}
                </div>
              </div>
              {nav ? <PopupStepButtons nav={nav} onStep={step} /> : null}
            </div>

            <div data-popup-details className="p-5 beside:min-h-0 beside:overflow-y-auto">
              <NftDetails item={shown} tagLinks={tagLinks} activity={activity} />
            </div>
          </div>

          <div className="min-h-0 overflow-y-auto overscroll-contain border-t bg-background p-4" data-lenis-prevent>
            {item.token?.collectHere ? (
              // Keyed by artwork: moving to the next one starts its own panel.
              <CollectFooter
                key={item.id}
                item={item}
                listings={activity?.resale ?? []}
                offers={activity?.offers ?? []}
                offersRoyalty={activity?.offersRoyalty ?? null}
                marketOffers={activity?.marketOffers ?? []}
                inquiryHref={buildInquiryHref(item)}
                onViewCart={viewCart}
              />
            ) : action.kind === "buy" ? (
              <a
                href={action.href}
                target="_blank"
                rel="noreferrer"
                className={buttonClasses("solid", "w-full justify-center")}
              >
                Buy
              </a>
            ) : (
              <Link href={buildInquiryHref(item)} className={buttonClasses("solid", "w-full justify-center")}>
                Inquire
              </Link>
            )}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
