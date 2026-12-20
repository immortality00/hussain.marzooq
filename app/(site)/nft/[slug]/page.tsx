import type { Metadata } from "next";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { NftListing } from "@/components/nft/NftListing";
import { JsonLd } from "@/components/seo/JsonLd";
import { getPageSettings } from "@/lib/server/page-settings";
import { getPageSeo } from "@/lib/server/page-seo";
import { getPublicNftWork } from "@/lib/server/public-work";
import { nftWorkFacts, workCreator } from "@/lib/server/work-pages";
import { workJsonLd, workMetadata } from "@/lib/seo/work-pages";

export const revalidate = 86400;

// No page is built ahead of time: each is made on its first visit and cached for
// a day; a save refreshes it at once. Without this export Next renders the route on
// every request and ignores `revalidate` (ISR1).
export async function generateStaticParams() {
  return [];
}

type Params = { params: Promise<{ slug: string }> };

// An artwork's own page (DL1): the NFT page with that artwork open.

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const work = await getPublicNftWork(slug);
  if (work?.state !== "found") return {};
  const seo = await getPageSeo("nft");
  return workMetadata(nftWorkFacts(work.item), seo.description);
}

export default async function NftWorkPage({ params }: Params) {
  const { slug } = await params;
  const { isActive } = await getPageSettings("nft");
  if (!isActive) redirect("/");

  const work = await getPublicNftWork(slug);
  if (!work) notFound();
  if (work.state === "moved") permanentRedirect(work.path);

  return (
    <>
      <JsonLd nodes={workJsonLd(nftWorkFacts(work.item), await workCreator())} />
      <NftListing openWork={work.item} />
    </>
  );
}
