import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HomePage } from "@/components/home/HomePage";
import { exhibitionPath, exhibitionTitle, placeOf } from "@/lib/exhibition-address";
import { workPageTitle } from "@/lib/media-address";
import { isWorkNameParam } from "@/lib/media-slug";
import { getExhibitionCity, type ExhibitionCity } from "@/lib/server/public-media";
import { workCreator } from "@/lib/server/work-pages";
import { buildPublicMetadata } from "@/lib/seo/page-metadata";
import { shareImageOf } from "@/lib/seo/work-pages";

export const revalidate = 86400;

// No page is built ahead of time: each is made on its first visit and cached for
// a day; a save refreshes it at once. Without this export Next renders the route on
// every request and ignores `revalidate` (ISR1).
export async function generateStaticParams() {
  return [];
}

type Params = { params: Promise<{ location: string }> };

// An exhibition city's own address (DL1): the homepage with that city's window open.

async function cityAt(location: string): Promise<ExhibitionCity | null> {
  return isWorkNameParam(location) ? getExhibitionCity(exhibitionPath(location)) : null;
}

const coverOf = (city: ExhibitionCity) =>
  city.works.find((work) => work.type === "image")?.secureUrl ?? city.works.find((work) => work.posterUrl)?.posterUrl ?? null;

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const city = await cityAt((await params).location);
  if (!city) return {};
  return buildPublicMetadata({
    title: workPageTitle(exhibitionTitle(city)),
    description: `Works by ${await workCreator()} exhibited in ${placeOf(city)}.`,
    path: city.href,
    image: shareImageOf(coverOf(city)),
  });
}

export default async function ExhibitionPage({ params }: Params) {
  const city = await cityAt((await params).location);
  if (!city) notFound();
  return <HomePage openCity={city} />;
}
