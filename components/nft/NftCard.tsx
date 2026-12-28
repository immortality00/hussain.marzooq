import Link from "next/link";
import SmartMediaPreview from "@/components/media/SmartMediaPreview";
import { buttonClasses } from "@/components/shared/Button";
import type { PublicNftItem } from "@/lib/server/public-nfts";
import {
  buildInquiryHref,
  displayStatus,
  editionLabel,
  editionSubline,
  inSecondary,
  isStamped,
  nftAction,
  SECONDARY_LABEL,
  statusLabel,
  type NftAction,
} from "./lib";
import { NftPrice } from "./NftPrice";
import { NftStatusBadge } from "./NftStatusBadge";
import { EditionEndsInline, EditionEndsRow, useEditionEnded } from "./EditionEnds";
import { NftOwnedOnArtwork } from "./collect/NftOwnedOnArtwork";
import { CardAddToCart } from "./collect/cart/CardAddToCart";
import { CardCartButtons } from "./collect/cart/CardCartButtons";
import { useCollect } from "./collect/CollectProvider";
import { CardOfferButton } from "./collect/offer/CardOfferButton";
import { TopOfferRow } from "./collect/offer/TopOfferRow";
import { useCanOffer } from "./collect/offer/useCanOffer";
import { cardOffer, CardResaleBuy } from "./collect/resale/CardResaleBuy";
import { expandOriginOf, rememberOrigin } from "@/lib/client/expand-origin";
import { NFT_POPUP_IMAGE_SIZES, preloadPopupImage } from "@/lib/client/preload-popup-image";

/** The front face's corners, `rounded-[2.25rem]`. */
const CARD_RADIUS = "36";

function openFromCard(card: HTMLElement, item: PublicNftItem, onOpen: (item: PublicNftItem) => void) {
  rememberOrigin(expandOriginOf(card.querySelector("[data-expand-card]") ?? card));
  onOpen(item);
}

export default function NftCard({
  item,
  onOpen,
  loadImageEagerly = false,
}: {
  item: PublicNftItem;
  onOpen: (item: PublicNftItem) => void;
  loadImageEagerly?: boolean;
}) {
  // An open edition whose end passes while the page is open turns Ended at that second, not at the next render.
  const ended = useEditionEnded(item);
  const shownStatus = ended ? "ended" : displayStatus(item);
  // Its own sale is over and collectors list copies of it (the listings the site last read from objkt).
  const secondary = inSecondary(shownStatus, Boolean(item.token?.resale));
  const inquiryHref = buildInquiryHref(item);
  const listed = nftAction(item);
  const action: NftAction = ended && listed.kind === "collect" ? { kind: "inquire", href: inquiryHref } : listed;
  // Once its own sale is over, the flipped card buys the cheapest collector's listing instead.
  const collect = useCollect();
  const listing = secondary && collect ? cardOffer(item, collect.collector.address) : null;
  const canOffer = useCanOffer(item);
  // Two actions a row: Inquire takes a whole one when an even number come before it.
  const before = (action.kind === "collect" ? 2 : action.kind === "buy" || listing ? 1 : 0) + (canOffer ? 1 : 0);

  return (
    <article id={`nft-${item.id}`} data-cursor-expand className="hm-nft-card group h-[26rem]">
      <div
        role="button"
        tabIndex={0}
        aria-label={`View ${item.title}`}
        onPointerDown={() => preloadPopupImage(item.mediaType === "video" ? null : item.mediaUrl, NFT_POPUP_IMAGE_SIZES)}
        onClick={(e) => openFromCard(e.currentTarget, item, onOpen)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openFromCard(e.currentTarget, item, onOpen);
          }
        }}
        className="hm-nft-flip h-full w-full cursor-pointer rounded-[2.25rem] outline-none focus-visible:ring-2 focus-visible:ring-foreground focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        <div
          data-expand-card={item.id}
          data-expand-radii={CARD_RADIUS}
          className="hm-nft-face absolute inset-0 overflow-hidden rounded-[2.25rem] border bg-muted"
        >
          <SmartMediaPreview
            mode={item.mediaUrl ? (item.mediaType === "video" ? "video" : "image") : "empty"}
            src={item.mediaUrl}
            title={item.title}
            fit={item.mediaType === "video" ? "contain" : "cover"}
            sizes="(max-width: 768px) 100vw, (max-width: 1280px) 50vw, 33vw"
            imagePriority={loadImageEagerly}
            imageClassName="object-cover transition-transform duration-700 group-hover:scale-[1.03]"
            emptyClassName="absolute inset-0 bg-muted"
          />

          <div className="pointer-events-none absolute inset-0 bg-linear-to-t from-black/80 via-black/15 to-transparent" />

          {/* The status on the left, "You own" on the right; on a touch screen the cart button has the corner, and they make room. */}
          <div className={`absolute inset-x-4 top-4 flex flex-wrap items-start justify-between gap-2${action.kind === "collect" ? " no-flip:top-6 no-flip:right-18" : ""}`}>
            <NftStatusBadge status={shownStatus} />
            {item.token ? (
              <div className="ml-auto">
                <NftOwnedOnArtwork item={item} />
              </div>
            ) : null}
          </div>

          {isStamped(shownStatus) ? (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <span className="flex rotate-[-14deg] flex-col items-center gap-1 rounded-md border-2 border-white/85 px-6 py-2 font-mono text-white/90">
                <span className="text-3xl font-semibold uppercase tracking-[0.32em]">{statusLabel(shownStatus)}</span>
                {secondary ? <span className="text-[11px] uppercase tracking-[0.2em]">{SECONDARY_LABEL}</span> : null}
              </span>
            </div>
          ) : null}

          <div className="absolute inset-x-0 bottom-0 p-5">
            <div className="text-2xl font-semibold tracking-tight text-white wrap-anywhere">{item.title}</div>
            <div className="mt-1.5 flex items-baseline justify-between gap-3 font-mono text-[11px] uppercase tracking-[0.2em] text-white/60">
              <span>{editionLabel(item)}</span>
              <EditionEndsInline item={item} className="shrink-0 text-right tabular-nums" />
            </div>
            <div className="mt-3 flex items-baseline justify-between gap-4 border-t border-white/15 pt-3 text-sm">
              <span className="font-semibold text-white"><NftPrice item={item} closed={ended} /></span>
              <span className="text-white/70">{editionSubline(item)}</span>
            </div>
          </div>
        </div>

        <div
          aria-hidden
          className="hm-nft-face hm-nft-face--back flex flex-col rounded-[2.25rem] border border-white/12 bg-neutral-950 p-6 text-white"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="font-mono text-[11px] uppercase tracking-[0.2em] text-white/55">
                {editionLabel(item)}
              </div>
              <h2 className="mt-2 truncate text-xl font-semibold tracking-tight">{item.title}</h2>
            </div>
            <span
              className={`flex shrink-0 flex-col items-end gap-0.5 border border-white/25 px-3 py-1 text-right font-mono text-[11px] uppercase tracking-[0.2em] text-white/80 ${secondary ? "rounded-2xl" : "rounded-full"}`}
            >
              <span>{statusLabel(shownStatus)}</span>
              {secondary ? <span className="text-white/60">{SECONDARY_LABEL}</span> : null}
            </span>
          </div>

          <dl className="mt-6 space-y-3.5 text-sm">
            <EditionEndsRow item={item} />
            <div className="flex items-baseline justify-between gap-4 border-t border-white/10 pt-3.5">
              <dt className="font-mono text-[11px] uppercase tracking-[0.2em] text-white/50">Price</dt>
              <dd className="font-semibold"><NftPrice item={item} closed={ended} /></dd>
            </div>
            <TopOfferRow item={item} />
            <div className="flex items-baseline justify-between gap-4 border-t border-white/10 pt-3.5">
              <dt className="font-mono text-[11px] uppercase tracking-[0.2em] text-white/50">Edition</dt>
              <dd className="text-right text-white/85">{editionSubline(item)}</dd>
            </div>
          </dl>

          <div className="mt-auto grid grid-cols-2 gap-3 pt-6">
            {action.kind === "buy" ? (
              <a
                href={action.href}
                target="_blank"
                rel="noreferrer"
                tabIndex={-1}
                onClick={(e) => e.stopPropagation()}
                className={buttonClasses("solid", "w-full justify-center", true)}
              >
                Buy
              </a>
            ) : action.kind === "collect" ? (
              <CardCartButtons item={item} free={action.free} />
            ) : listing ? (
              <CardResaleBuy item={item} listing={listing} />
            ) : null}
            {canOffer ? <CardOfferButton item={item} /> : null}
            <Link
              href={inquiryHref}
              tabIndex={-1}
              onClick={(e) => e.stopPropagation()}
              className={buttonClasses("ghost", `w-full justify-center${before % 2 === 0 ? " col-span-2" : ""}`, true)}
            >
              Inquire
            </Link>
          </div>
        </div>
      </div>
      {action.kind === "collect" ? <CardAddToCart item={item} /> : null}
    </article>
  );
}
