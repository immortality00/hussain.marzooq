import type { Metadata } from "next";
import { HomePage } from "@/components/home/HomePage";
import { getPageSeo } from "@/lib/server/page-seo";
import { buildPublicMetadata } from "@/lib/seo/page-metadata";

export const revalidate = 86400;

export async function generateMetadata(): Promise<Metadata> {
  const seo = await getPageSeo("home");
  return buildPublicMetadata({
    title: seo.title,
    description: seo.description,
    path: "/",
    image: seo.ogImageUrl,
  });
}

export default function Home() {
  return <HomePage />;
}
