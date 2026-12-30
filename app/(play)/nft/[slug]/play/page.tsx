import type { Metadata } from "next";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { ExitToArtwork } from "@/components/nft/FullScreen";
import { LiveArtwork } from "@/components/nft/LiveArtwork";
import SmartImage from "@/components/shared/SmartImage";
import { absoluteUrl } from "@/lib/seo/site-url";
import { workMetadata } from "@/lib/seo/work-pages";
import { getPageSeo } from "@/lib/server/page-seo";
import { getPageSettings } from "@/lib/server/page-settings";
import { getPublicNftWork } from "@/lib/server/public-work";
import { nftWorkFacts } from "@/lib/server/work-pages";

export const revalidate = 86400;

// Made on its first visit and cached, like every artwork's page (ISR1).
export async function generateStaticParams() {
  return [];
}

type Params = { params: Promise<{ slug: string }> };

// An interactive artwork alone, filling the screen: the address to send, also inside the apps' own browsers. It sits
// outside the (site) group, so it has no bar and no footer. Search engines are pointed at the artwork's own page.

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const work = await getPublicNftWork(slug);
  if (work?.state !== "found" || !work.item.play) return {};
  const seo = await getPageSeo("nft");
  const metadata = workMetadata(nftWorkFacts(work.item), seo.description);
  return { ...metadata, openGraph: { ...metadata.openGraph, url: absoluteUrl(`${work.item.href}/play`) } };
}

export default async function NftPlayPage({ params }: Params) {
  const { slug } = await params;
  const { isActive } = await getPageSettings("nft");
  if (!isActive) redirect("/");

  const work = await getPublicNftWork(slug);
  if (!work) notFound();
  if (work.state === "moved") permanentRedirect(`${work.path}/play`);
  const { item } = work;
  if (!item.play) permanentRedirect(item.href);

  return (
    <main id="main-content" tabIndex={-1} className="fixed inset-0 z-10 h-dvh bg-black">
      <h1 className="sr-only">{item.title}</h1>
      <LiveArtwork
        src={item.play}
        title={item.title}
        alone
        cover={item.mediaUrl ? <SmartImage src={item.mediaUrl} alt="" fill sizes="100vw" className="object-contain" /> : null}
      />
      <ExitToArtwork href={item.href} />
    </main>
  );
}
