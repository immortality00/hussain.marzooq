import type { Metadata } from "next";
import SmartImage from "@/components/shared/SmartImage";
import { DetailPage } from "@/components/shared/DetailPage";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/server/db";
import { buildFallback } from "@/lib/server/public-read";
import { getPageSeo } from "@/lib/server/page-seo";
import { buildPublicMetadata } from "@/lib/seo/page-metadata";
import { getServiceWorkLink } from "@/lib/server/public-services";
import { PageHeader } from "@/components/shared/PageHeader";
import { getAllPageSettings } from "@/lib/server/page-settings";
import { Button } from "@/components/shared/Button";
import { getSearchProfile } from "@/lib/server/page-sections";
import { publishedProfile } from "@/lib/seo/search-profile";
import { breadcrumbNode } from "@/lib/seo/structured-data";
import { serviceNode } from "@/lib/seo/structured-data-content";
import { JsonLd } from "@/components/seo/JsonLd";

export const revalidate = 86400;

// No page is built ahead of time: each is made on its first visit and cached for
// a day; a save refreshes it at once. Without this export Next renders the route on
// every request and ignores `revalidate` (ISR1).
export async function generateStaticParams() {
  return [];
}

type PublicService = { name: string; description: string; imageUrl: string };

async function getPublicService(slug: string): Promise<PublicService | null> {
  try {
    const db = await getDb();
    const doc = await db
      .collection("services")
      .findOne({ slug, isActive: true, isArchived: { $ne: true } });
    if (!doc) return null;
    return {
      name: typeof doc.name === "string" ? doc.name : "",
      description: typeof doc.description === "string" ? doc.description : "",
      imageUrl: typeof doc.imageUrl === "string" ? doc.imageUrl : "",
    };
  } catch (error) {
    return buildFallback(error, null);
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const [service, seo] = await Promise.all([getPublicService(slug), getPageSeo("services-detail")]);
  if (!service) return {};

  return buildPublicMetadata({
    title: seo.title.replaceAll("{name}", service.name),
    description: service.description.slice(0, 200) || seo.description.replaceAll("{name}", service.name),
    path: `/services/${slug}`,
    image: service.imageUrl,
  });
}

export default async function ServiceDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  const db = await getDb();

  const doc = await db
    .collection("services")
    .findOne({ slug, isActive: true, isArchived: { $ne: true } });

  if (!doc) notFound();

  const name = typeof doc.name === "string" ? doc.name : "";
  const description =
    typeof doc.description === "string" ? doc.description : "";
  const imageUrl = typeof doc.imageUrl === "string" ? doc.imageUrl : "";
  const category = typeof doc.category === "string" ? doc.category : "others";
  const currency = typeof doc.currency === "string" ? doc.currency : "AED";
  const startingPrice =
    typeof doc.startingPrice === "number" ? doc.startingPrice : null;

  const workPage = typeof doc.workPage === "string" ? doc.workPage : "";

  const [pageSettings, searchProfile] = await Promise.all([getAllPageSettings(), getSearchProfile()]);
  const activePages = new Set(pageSettings.filter((p) => p.isActive).map((p) => p.slug));
  const workLink = await getServiceWorkLink(category, workPage, activePages);

  return (
    <>
      <JsonLd
        nodes={[
          serviceNode(
            { slug, name, description, imageUrl, currency, startingPrice },
            publishedProfile(searchProfile),
          ),
          breadcrumbNode([
            { name: "Services", path: "/services" },
            { name, path: `/services/${slug}` },
          ]),
        ]}
      />
      <DetailPage backHref="/services" className="pb-12 sm:pb-16">
        <section className="grid gap-8 lg:grid-cols-[0.95fr_1.05fr] lg:items-start">
          <div className="space-y-5">
            <div className="space-y-3">
              <PageHeader title={name} />

              {startingPrice !== null ? (
                <div className="inline-flex rounded-full border px-4 py-2 text-sm text-muted-foreground">
                  Starting from {currency} {startingPrice}
                </div>
              ) : null}
            </div>

            {description ? (
              <p className="max-w-xl whitespace-pre-wrap text-base leading-7 text-muted-foreground">
                {description}
              </p>
            ) : null}

            <div className="flex flex-wrap gap-3 pt-2">
              <Button
                variant="solid"
                href={`/contact?service=${encodeURIComponent(slug)}&category=${encodeURIComponent(category)}`}
              >
                Book this service
              </Button>

              {workLink && <Button href={workLink.href}>{workLink.label}</Button>}
            </div>
          </div>

          <div className="overflow-hidden rounded-[2rem] border bg-muted">
            {imageUrl ? (
              <SmartImage
                src={imageUrl}
                alt={name}
                width={1600}
                height={1100}
                className="h-auto w-full object-cover"
                preload
              />
            ) : (
              <div className="min-h-[420px] bg-muted" />
            )}
          </div>
        </section>
      </DetailPage>
    </>
  );
}
