import type { Metadata } from "next";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { MediaGrid } from "@/components/media/MediaGrid";
import { VideographyListing } from "@/components/media/VideographyListing";
import { PageHeader } from "@/components/shared/PageHeader";
import { DetailPage } from "@/components/shared/DetailPage";
import { StickyCta } from "@/components/site/StickyCta";
import { JsonLd } from "@/components/seo/JsonLd";
import { getPageSettings } from "@/lib/server/page-settings";
import { getPageSeo } from "@/lib/server/page-seo";
import { getTagMeta, getTagPage, type TagPageData } from "@/lib/server/tag-pages";
import { getPublicWork } from "@/lib/server/public-work";
import { mediaWorkFacts, workCreator } from "@/lib/server/work-pages";
import { buildPublicMetadata } from "@/lib/seo/page-metadata";
import { breadcrumbNode } from "@/lib/seo/structured-data";
import { workJsonLd, workMetadata } from "@/lib/seo/work-pages";

export const revalidate = 86400;

// No page is built ahead of time: each is made on its first visit and cached for
// a day; a save refreshes it at once. Without this export Next renders the route on
// every request and ignores `revalidate` (ISR1).
export async function generateStaticParams() {
  return [];
}

type Params = { params: Promise<{ slug: string }> };

// A tag's page, or a film's own page (DL1): tags and films share the names under /videography.

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const meta = await getTagMeta({ category: "videography", tagSlug: slug });
  if (meta) {
    return buildPublicMetadata({
      title: meta.seo.title.replaceAll("{tag}", meta.tag.label),
      description: meta.seo.description.replaceAll("{tag}", meta.tag.label),
      path: `/videography/${meta.tag.slug}`,
      image: meta.seo.ogImageUrl,
    });
  }
  const work = await getPublicWork("videography", slug);
  if (work?.state !== "found") return {};
  const seo = await getPageSeo("videography");
  return workMetadata(mediaWorkFacts(work.item, "videography"), seo.description);
}

export default async function VideographySlugPage({ params }: Params) {
  const { slug } = await params;
  const { isActive } = await getPageSettings("videography");
  if (!isActive) redirect("/");

  const data = await getTagPage({ category: "videography", mediaMode: "video", tagSlug: slug });
  if (data) return <VideographyTagPage data={data} />;

  const work = await getPublicWork("videography", slug);
  if (!work) notFound();
  if (work.state === "moved") permanentRedirect(work.path);

  return (
    <>
      <JsonLd nodes={workJsonLd(mediaWorkFacts(work.item, "videography"), await workCreator())} />
      <VideographyListing openWork={work.item} />
    </>
  );
}

function VideographyTagPage({ data }: { data: TagPageData }) {
  return (
    <>
      <JsonLd
        nodes={[
          breadcrumbNode([
            { name: "Videography", path: "/videography" },
            { name: data.tag.label, path: `/videography/${data.tag.slug}` },
          ]),
        ]}
      />
      <DetailPage backHref="/videography" className="pb-16" bar={{ title: data.header.title }}>
        <PageHeader
          title={data.header.title}
          description={data.header.description}
          className="max-w-3xl"
        />

        <MediaGrid
          items={data.items}
          mediaMode="video"
          searchCategory="videography"
          lockedTag={data.tag.slug}
          tagLinks={data.tagLinks}
          navChips={data.chips}
        />
      </DetailPage>

      <StickyCta
        title={data.stickyCta.title}
        description={data.stickyCta.description}
        buttonLabel={data.stickyCta.buttonLabel}
      />
    </>
  );
}
