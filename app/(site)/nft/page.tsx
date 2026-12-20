import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { NftListing } from "@/components/nft/NftListing";
import { getPageSeo } from "@/lib/server/page-seo";
import { getPageSettings } from "@/lib/server/page-settings";
import { buildPublicMetadata } from "@/lib/seo/page-metadata";

export const revalidate = 86400;

export async function generateMetadata(): Promise<Metadata> {
  const seo = await getPageSeo("nft");
  return buildPublicMetadata({
    title: seo.title,
    description: seo.description,
    path: "/nft",
    image: seo.ogImageUrl,
  });
}

export default async function NftPage() {
  const { isActive } = await getPageSettings("nft");
  if (!isActive) redirect("/");

  return <NftListing />;
}
