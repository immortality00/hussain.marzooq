import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { VideographyListing } from "@/components/media/VideographyListing";
import { getPageSeo } from "@/lib/server/page-seo";
import { getPageSettings } from "@/lib/server/page-settings";
import { buildPublicMetadata } from "@/lib/seo/page-metadata";

export const revalidate = 86400;

export async function generateMetadata(): Promise<Metadata> {
  const seo = await getPageSeo("videography");
  return buildPublicMetadata({
    title: seo.title,
    description: seo.description,
    path: "/videography",
    image: seo.ogImageUrl,
  });
}

export default async function VideographyPage() {
  const { isActive } = await getPageSettings("videography");
  if (!isActive) redirect("/");

  return <VideographyListing />;
}
