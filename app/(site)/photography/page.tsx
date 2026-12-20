import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PhotographyListing } from "@/components/photography/PhotographyListing";
import { getPageSeo } from "@/lib/server/page-seo";
import { getPageSettings } from "@/lib/server/page-settings";
import { buildPublicMetadata } from "@/lib/seo/page-metadata";

export const revalidate = 86400;

export async function generateMetadata(): Promise<Metadata> {
  const seo = await getPageSeo("photography");
  return buildPublicMetadata({
    title: seo.title,
    description: seo.description,
    path: "/photography",
    image: seo.ogImageUrl,
  });
}

export default async function PhotographyPage() {
  const { isActive } = await getPageSettings("photography");
  if (!isActive) redirect("/");

  return <PhotographyListing />;
}
