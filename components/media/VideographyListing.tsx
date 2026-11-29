import { MediaGrid } from "@/components/media/MediaGrid";
import { PortfolioFallbackPanel } from "@/components/site/PortfolioFallbackPanel";
import { StickyCta } from "@/components/site/StickyCta";
import { PageHeader } from "@/components/shared/PageHeader";
import { TitleBarFrame } from "@/components/shared/title-bar/TitleBarFrame";
import { JsonLd } from "@/components/seo/JsonLd";
import { popupImageOf } from "@/components/media/utils";
import { preloadPopupImage } from "@/lib/client/preload-popup-image";
import { toEmbedUrl } from "@/lib/video-embed";
import { getDisciplineTagNav } from "@/lib/server/tag-pages";
import { getPageSeo } from "@/lib/server/page-seo";
import { getPageSections } from "@/lib/server/page-sections";
import { getShowreelItem, getVideographyItems } from "@/lib/server/public-media";
import type { PublicMediaItem } from "@/lib/server/media-serializers";
import { videoObjectNode } from "@/lib/seo/structured-data-content";

/** The Videography page, and a film's own page (DL1): the same page with that film open. */
export async function VideographyListing({ openWork = null }: { openWork?: PublicMediaItem | null }) {
  const [showreel, videos, nav, seo, sections] = await Promise.all([
    getShowreelItem(),
    getVideographyItems(),
    getDisciplineTagNav({ category: "videography", mediaMode: "video" }),
    getPageSeo("videography"),
    getPageSections("videography"),
  ]);
  if (openWork) preloadPopupImage(popupImageOf(openWork));
  const showreelEmbed =
    showreel?.type === "embed" && showreel.embedUrl
      ? (toEmbedUrl(showreel.embedUrl) ?? showreel.embedUrl)
      : null;
  const showreelFile = showreel?.type === "video" ? showreel.secureUrl : null;
  // A film's own page marks up that film; the showreel is the Videography page's video.
  const showreelVideo =
    showreel && !openWork
      ? videoObjectNode({
          name: showreel.title || "Showreel",
          description: showreel.description,
          posterUrl: showreel.posterUrl,
          contentUrl: showreelFile,
          embedUrl: showreelEmbed,
          uploadDate: showreel.createdAt,
        })
      : null;

  return (
    <>
      <JsonLd nodes={[showreelVideo]} />
      <TitleBarFrame title={seo.headerTitle}>
        <main className="section-shell py-16">
          <PageHeader
            title={seo.headerTitle}
            description={seo.headerDescription}
            className="max-w-3xl"
          />

          {showreel?.type === "video" && showreel.secureUrl ? (
            <section
              id="showreel"
              className="mt-10 overflow-hidden rounded-[2rem] border bg-muted scroll-mt-24"
            >
              <div className="aspect-video w-full bg-black">
                <video
                  className="h-full w-full"
                  controls
                  playsInline
                  preload="metadata"
                  src={showreel.secureUrl}
                />
              </div>
            </section>
          ) : showreelEmbed ? (
            <section
              id="showreel"
              className="mt-10 overflow-hidden rounded-[2rem] border bg-muted scroll-mt-24"
            >
              <div className="aspect-video w-full bg-black">
                <iframe
                  className="h-full w-full"
                  src={showreelEmbed}
                  title={showreel?.title || "Showreel"}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                  loading="lazy"
                />
              </div>
            </section>
          ) : null}

          {videos.length > 0 ? (
            <MediaGrid
              items={videos}
              mediaMode="video"
              searchCategory="videography"
              tagLinks={nav.tagLinks}
              navChips={nav.chips}
              openWork={openWork}
              page={openWork ? { path: "/videography", title: seo.title } : null}
            />
          ) : (
            <PortfolioFallbackPanel
              title="Films, events, dance, and moving-image work with rhythm."
              text="Video direction shaped around atmosphere, pacing, movement, and cinematic clarity."
              items={[
                {
                  title: "Dance & movement",
                  text: "Body language, timing, rhythm, and physical energy translated through the camera.",
                },
                {
                  title: "Events & festivals",
                  text: "Coverage built around atmosphere, pacing, people, and the emotion of the moment.",
                },
                {
                  title: "Fashion & weddings",
                  text: "Moving-image stories with elegance, texture, and strong visual direction.",
                },
              ]}
              links={[
                { href: "/services", label: "View services" },
                {
                  href: "/contact?category=videography",
                  label: "Book video",
                  primary: true,
                },
              ]}
            />
          )}
        </main>
      </TitleBarFrame>

      <StickyCta
        title={sections.stickyCta.title}
        description={sections.stickyCta.description}
        buttonLabel={sections.stickyCta.buttonLabel}
      />
    </>
  );
}
