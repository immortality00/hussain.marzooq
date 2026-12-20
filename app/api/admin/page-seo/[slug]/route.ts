import { NextRequest, NextResponse } from "next/server";
import { revalidateHomePages, revalidatePublicPattern, revalidatePublicTree } from "@/app/api/_lib/revalidate";
import { isAdminAuthedServer } from "@/lib/auth/admin";
import { getDb } from "@/lib/server/db";
import { ALL_SEO_SLUGS } from "@/lib/server/page-seo";
import { storedPageSeo } from "@/lib/server/admin-pages";
import { changedSinceOpened, recordChangedResponse } from "@/app/api/_lib/record-version";

const SLUG_TO_PATH: Record<string, string> = {
  home: "/",
  about: "/about",
  photography: "/photography",
  videography: "/videography",
  nft: "/nft",
  dancing: "/dancing",
  "web-development": "/web-development",
  contact: "/contact",
  services: "/services",
  people: "/people",
  "people-detail": "/people/[slug]",
  "services-detail": "/services/[slug]",
  "blog-detail": "/blog/[slug]",
  privacy: "/privacy",
  "photography-tag": "/photography/[slug]",
  "videography-tag": "/videography/[slug]",
  blog: "/blog",
  testimonials: "/testimonials",
};

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const ok = await isAdminAuthedServer();
  if (!ok) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { slug } = await params;
  if (!ALL_SEO_SLUGS.includes(slug)) {
    return NextResponse.json({ error: "Unknown slug" }, { status: 400 });
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Body must be a JSON object" }, { status: 400 });
  }
  const update: Record<string, string | Date> = { updatedAt: new Date() };
  if (typeof body.title === "string") update.title = body.title;
  if (typeof body.description === "string") update.description = body.description;
  if (typeof body.headerTitle === "string") update.headerTitle = body.headerTitle;
  if (typeof body.headerDescription === "string")
    update.headerDescription = body.headerDescription;
  if (typeof body.ogImageUrl === "string") update.ogImageUrl = body.ogImageUrl;

  const db = await getDb();
  const existing = await db.collection("page_seo").findOne({ slug });
  if (changedSinceOpened(req, existing)) return recordChangedResponse(await storedPageSeo(db, slug));

  await db
    .collection("page_seo")
    .updateOne({ slug }, { $set: update }, { upsert: true });

  const path = SLUG_TO_PATH[slug];
  if (path?.includes("[")) {
    revalidatePublicPattern(path);
  } else if (path === "/") {
    revalidateHomePages();
  } else if (path) {
    // The page and everything under it: a work's own page shows its listing's header, and
    // takes the listing's description when it has none of its own (DL1).
    revalidatePublicTree(path);
  }

  return NextResponse.json({ ok: true, item: await storedPageSeo(db, slug) });
}
