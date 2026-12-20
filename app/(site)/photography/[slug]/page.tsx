import type { Metadata } from "next";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import PhotographyViewer from "@/components/photography/PhotographyViewer";
import { PhotographyListing } from "@/components/photography/PhotographyListing";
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

// A tag's page, or a photo's own page (DL1): tags and photos share the names under /photography.

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const meta = await getTagMeta({ category: "photography", tagSlug: slug });
  if (meta) {
    return buildPublicMetadata({
      title: meta.seo.title.replaceAll("{tag}", meta.tag.label),
      description: meta.seo.description.replaceAll("{tag}", meta.tag.label),
      path: `/photography/${meta.tag.slug}`,
      image: meta.seo.ogImageUrl,
    });
  }
  const work = await getPublicWork("photography", slug);
  if (work?.state !== "found") return {};
  const seo = await getPageSeo("photography");
  return workMetadata(mediaWorkFacts(work.item, "photography"), seo.description);
}

export default async function PhotographySlugPage({ params }: Params) {
  const { slug } = await params;
  const { isActive } = await getPageSettings("photography");
  if (!isActive) redirect("/");

  const data = await getTagPage({ category: "photography", mediaMode: "image", tagSlug: slug });
  if (data) return <PhotographyTagPage data={data} />;

  const work = await getPublicWork("photography", slug);
  if (!work) notFound();
  if (work.state === "moved") permanentRedirect(work.path);

  return (
    <>
      <JsonLd nodes={workJsonLd(mediaWorkFacts(work.item, "photography"), await workCreator())} />
      <PhotographyListing openWork={work.item} />
    </>
  );
}

function PhotographyTagPage({ data }: { data: TagPageData }) {
  return (
    <>
      <JsonLd
        nodes={[
          breadcrumbNode([
            { name: "Photography", path: "/photography" },
            { name: data.tag.label, path: `/photography/${data.tag.slug}` },
          ]),
        ]}
      />
      <DetailPage backHref="/photography" className="pb-32" bar={{ title: data.header.title }}>
        <PageHeader
          title={data.header.title}
          description={data.header.description}
          className="max-w-3xl"
        />

        <PhotographyViewer
          items={data.items}
          searchCategory="photography"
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
