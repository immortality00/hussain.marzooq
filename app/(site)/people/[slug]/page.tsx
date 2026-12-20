import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPersonPageBySlug, getPublicPersonBySlug } from "@/lib/server/public-people";
import PersonPasswordForm from "./PersonPasswordForm";
import { PersonAccessCheck } from "./PersonAccessCheck";
import { PersonProfile } from "./PersonProfile";
import { PersonStateCard } from "@/components/people/PersonStateCard";
import { getAllPageSettings } from "@/lib/server/page-settings";
import { getPageSections } from "@/lib/server/page-sections";
import { getPageSeo } from "@/lib/server/page-seo";
import { getTagLinks } from "@/lib/server/tag-pages";
import { buildPublicMetadata } from "@/lib/seo/page-metadata";
import { EMPTY_PROFILE_ROBOTS, hasPublicWork } from "@/lib/person-indexing";

// Cached like the other public pages: nothing here reads a visitor's cookie. A
// password-protected profile shows its lock; once unlocked, its work opens at
// /people/<slug>/unlocked, which is rendered on every visit. A save refreshes the
// page at once; the day is only the fallback.
export const revalidate = 86400;

// An empty list makes each profile on its first visit, then serves it from the
// cache. Without this export Next renders the route on every request (ISR1).
export async function generateStaticParams() {
  return [];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const [person, seo] = await Promise.all([
    getPublicPersonBySlug(slug),
    getPageSeo("people-detail"),
  ]);
  if (!person) {
    return { title: "Private profile", robots: { index: false, follow: false } };
  }
  const metadata = buildPublicMetadata({
    title: seo.title.replaceAll("{name}", person.name),
    description: seo.description.replaceAll("{name}", person.name),
    path: `/people/${slug}`,
    image: person.featuredImage ?? person.avatarUrl ?? undefined,
    type: "profile",
  });
  return hasPublicWork(person) ? metadata : { ...metadata, robots: EMPTY_PROFILE_ROBOTS };
}

export default async function PersonDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [state, pageSettings, sections, tagLinks] = await Promise.all([
    getPersonPageBySlug(slug),
    getAllPageSettings(),
    getPageSections("people-detail"),
    getTagLinks(),
  ]);

  if (state.state === "missing") notFound();

  if (state.state === "locked") {
    return (
      <>
        <PersonAccessCheck slug={state.slug} />
        <PersonPasswordForm
          slug={state.slug}
          name={state.name}
          bio={state.bio}
          avatarUrl={state.avatarUrl}
        />
      </>
    );
  }

  if (state.state === "unavailable") {
    return (
      <>
        <PersonAccessCheck slug={state.slug} />
        <PersonStateCard name={state.name} avatarUrl={state.avatarUrl}>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">Content not available.</p>
        </PersonStateCard>
      </>
    );
  }

  return (
    <PersonProfile person={state.person} pageSettings={pageSettings} sections={sections} tagLinks={tagLinks} />
  );
}
