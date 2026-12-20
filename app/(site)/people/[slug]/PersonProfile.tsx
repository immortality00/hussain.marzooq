import SmartImage from "@/components/shared/SmartImage";
import { MediaGrid } from "@/components/media/MediaGrid";
import { PortfolioFallbackPanel } from "@/components/site/PortfolioFallbackPanel";
import { StickyCta } from "@/components/site/StickyCta";
import RemovalRequestButton from "@/components/people/RemovalRequestButton";
import { DetailPage } from "@/components/shared/DetailPage";
import { AnimatedText } from "@/components/shared/AnimatedText";
import { JsonLd } from "@/components/seo/JsonLd";
import { breadcrumbNode } from "@/lib/seo/structured-data";
import type { TagLinks } from "@/components/media/types";
import type { PublicPersonDetail } from "@/lib/server/public-people";
import type { PageSettings } from "@/lib/server/page-settings";
import type { PageSectionsMap } from "@/lib/server/page-sections";

// A person's profile with their work: the public page of an open profile, and the
// unlocked page of a password-protected one (/people/<slug>/unlocked).
export function PersonProfile({
  person,
  pageSettings,
  sections,
  tagLinks,
}: {
  person: PublicPersonDetail;
  pageSettings: PageSettings[];
  sections: PageSectionsMap["people-detail"];
  tagLinks: TagLinks;
}) {
  const activeSet = new Set(pageSettings.filter((p) => p.isActive).map((p) => p.slug));

  return (
    <>
      <JsonLd
        nodes={[
          breadcrumbNode([
            { name: "People", path: "/people" },
            { name: person.name, path: `/people/${person.slug}` },
          ]),
        ]}
      />
      <DetailPage
        backHref="/people"
        className="pb-12 sm:pb-16"
        bar={{ title: person.name, avatarUrl: person.avatarUrl ?? null }}
      >
        <section className="mx-auto max-w-3xl text-center">
          <div className="flex justify-center">
            <div
              data-title-avatar=""
              className="relative h-28 w-28 overflow-hidden rounded-full border bg-muted sm:h-36 sm:w-36"
            >
              {person.avatarUrl ? (
                <SmartImage
                  src={person.avatarUrl}
                  alt={person.name}
                  fill
                  className="object-cover"
                  sizes="144px"
                  preload
                />
              ) : (
                <div className="h-full w-full bg-muted" />
              )}
            </div>
          </div>

          <h1 data-title-heading="" className="mt-6 text-4xl font-semibold tracking-tight wrap-anywhere sm:text-5xl">
            <AnimatedText revealOnLoad>{person.name}</AnimatedText>
          </h1>

          {person.bio ? (
            <div className="mt-5 whitespace-pre-wrap text-sm leading-7 text-muted-foreground sm:text-base">
              {person.bio}
            </div>
          ) : null}
        </section>

        {person.mediaItems.length > 0 ? (
          <div className="mt-12">
            <MediaGrid items={person.mediaItems} tagLinks={tagLinks} />
          </div>
        ) : (
          <PortfolioFallbackPanel
            title={`A focused visual profile for ${person.name}.`}
            text="Portraits, collaborations, and related work can be explored through the main photography and video sections."
            items={[
              {
                title: "Photography",
                text: "Portraits, fashion, weddings, events, and cinematic still work.",
              },
              {
                title: "Videography",
                text: "Movement, performance, events, and visual stories in motion.",
              },
              {
                title: "Booking",
                text: "Start a related shoot, collaboration, or people-focused project.",
              },
            ]}
            links={[
              ...(activeSet.has("photography") ? [{ href: "/photography", label: "Photography" }] : []),
              { href: "/contact?category=photography", label: "Book", primary: true },
            ]}
          />
        )}

        <RemovalRequestButton slug={person.slug} />
      </DetailPage>

      <StickyCta
        title={sections.stickyCta.title}
        description={sections.stickyCta.description}
        buttonLabel={sections.stickyCta.buttonLabel}
        href={`/contact?service=Portrait%20Inquiry&category=photography&context=${encodeURIComponent(`Inquiry source: /people/${person.slug}\nRelated profile: ${person.name}`)}`}
      />
    </>
  );
}
