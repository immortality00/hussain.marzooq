import PhotographyViewer from "@/components/photography/PhotographyViewer";
import { PortfolioFallbackPanel } from "@/components/site/PortfolioFallbackPanel";
import { StickyCta } from "@/components/site/StickyCta";
import { PageHeader } from "@/components/shared/PageHeader";
import { TitleBarFrame } from "@/components/shared/title-bar/TitleBarFrame";
import { preloadPopupImage } from "@/lib/client/preload-popup-image";
import { getPhotographyItems } from "@/lib/server/public-media";
import { getDisciplineTagNav } from "@/lib/server/tag-pages";
import { getPageSeo } from "@/lib/server/page-seo";
import { getPageSections } from "@/lib/server/page-sections";
import type { PublicMediaItem } from "@/lib/server/media-serializers";

/** The Photography page, and a photo's own page (DL1): the same page with that photo open. */
export async function PhotographyListing({ openWork = null }: { openWork?: PublicMediaItem | null }) {
  const [items, nav, seo, sections] = await Promise.all([
    getPhotographyItems(),
    getDisciplineTagNav({ category: "photography", mediaMode: "image" }),
    getPageSeo("photography"),
    getPageSections("photography"),
  ]);
  // The photo starts downloading with the page, so the popup finds it arriving.
  if (openWork) preloadPopupImage(openWork.secureUrl);

  return (
    <>
      <TitleBarFrame title={seo.headerTitle}>
        <main className="section-shell pt-8 pb-32">
          <PageHeader
            title={seo.headerTitle}
            description={seo.headerDescription}
            className="max-w-3xl"
          />

          {items.length > 0 ? (
            <PhotographyViewer
              items={items}
              searchCategory="photography"
              tagLinks={nav.tagLinks}
              navChips={nav.chips}
              openWork={openWork}
              page={openWork ? { path: "/photography", title: seo.title } : null}
            />
          ) : (
            <PortfolioFallbackPanel
              title="Portraits, fashion, weddings, and atmosphere-led image work."
              text="A photography direction built around emotion, presence, styling, and cinematic composition."
              items={[
                {
                  title: "Portraits",
                  text: "Strong presence, expressive framing, and a clear visual identity for people-focused work.",
                },
                {
                  title: "Fashion",
                  text: "Editorial mood, movement, styling, and image construction with a premium finish.",
                },
                {
                  title: "Weddings",
                  text: "Emotional coverage shaped with intimacy, elegance, and an artistic point of view.",
                },
              ]}
              links={[
                { href: "/services", label: "View services" },
                {
                  href: "/contact?category=photography",
                  label: "Book photography",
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
