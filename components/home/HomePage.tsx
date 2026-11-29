import { JsonLd } from "@/components/seo/JsonLd";
import { HomeCreativeSystem } from "@/components/home/HomeCreativeSystem";
import { HomeExhibitionGlobe } from "@/components/home/HomeExhibitionGlobe";
import { HomeFeaturedWork } from "@/components/home/HomeFeaturedWork";
import { HomeHero } from "@/components/home/HomeHero";
import { HomeServicesPreview } from "@/components/home/HomeServicesPreview";
import { HomeTrust } from "@/components/home/HomeTrust";
import { StickyCta } from "@/components/site/StickyCta";
import { getPageSeo } from "@/lib/server/page-seo";
import { getPageSections, getSearchProfile } from "@/lib/server/page-sections";
import { getPublicServicesData } from "@/lib/server/public-services";
import { getPublicTestimonials } from "@/lib/server/testimonials";
import { getAllPageSettings } from "@/lib/server/page-settings";
import { getExhibitionCities, type ExhibitionCity } from "@/lib/server/public-media";
import { getTagLinks } from "@/lib/server/tag-pages";
import { publishedProfile } from "@/lib/seo/search-profile";
import { personNode, websiteNode } from "@/lib/seo/structured-data";

/** The homepage, and an exhibition city's own address (DL1): the same page with that city's window open. */
export async function HomePage({ openCity = null }: { openCity?: ExhibitionCity | null }) {
  const [servicesData, testimonials, pageSettings, seo, sections, exhibitionCities, searchProfile, tagLinks] =
    await Promise.all([
      getPublicServicesData(),
      getPublicTestimonials(3),
      getAllPageSettings(),
      getPageSeo("home"),
      getPageSections("home"),
      getExhibitionCities(),
      getSearchProfile(),
      getTagLinks(),
    ]);

  const activeSet = new Set(pageSettings.filter((p) => p.isActive).map((p) => p.slug));
  const profile = publishedProfile(searchProfile);

  return (
    <>
      {openCity ? null : <JsonLd nodes={[websiteNode(profile), personNode(profile)]} />}
      <main>
        <HomeHero
          activeSet={activeSet}
          photos={sections.hero.images}
          headerTitle={seo.headerTitle}
          headerDescription={seo.headerDescription}
        />
        <HomeExhibitionGlobe cities={exhibitionCities} tagLinks={tagLinks} openCity={openCity} homeTitle={seo.title} />
        <HomeFeaturedWork activeSet={activeSet} cards={sections.featuredCards} />
        <section className="section-shell border-t border-border pt-12 sm:pt-16">
          <div className="grid gap-5 lg:grid-cols-2">
            <HomeCreativeSystem activeSet={activeSet} content={sections.creativeSystem} />
            <HomeServicesPreview
              services={servicesData.services.slice(0, 3)}
              activeSet={activeSet}
              content={sections.servicesPreview}
            />
          </div>
        </section>
        <HomeTrust testimonials={testimonials.items} content={sections.trust} />
      </main>

      <StickyCta
        title={sections.stickyCta.title}
        description={sections.stickyCta.description}
        buttonLabel={sections.stickyCta.buttonLabel}
      />
    </>
  );
}
