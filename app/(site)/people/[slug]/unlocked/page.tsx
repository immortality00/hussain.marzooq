import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getUnlockedPersonPage } from "@/lib/server/public-people";
import { getAllPageSettings } from "@/lib/server/page-settings";
import { getPageSections } from "@/lib/server/page-sections";
import { getTagLinks } from "@/lib/server/tag-pages";
import { personPath } from "@/lib/person-paths";
import { PersonProfile } from "../PersonProfile";

// A password-protected profile with its hidden work, for a browser holding its unlock
// cookie. Rendered on every visit and never cached; without a valid cookie (or for a
// profile that isn't password-protected) it sends the visitor to the public page.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Private profile",
  robots: { index: false, follow: false },
};

export default async function UnlockedPersonPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [state, pageSettings, sections, tagLinks] = await Promise.all([
    getUnlockedPersonPage(slug),
    getAllPageSettings(),
    getPageSections("people-detail"),
    getTagLinks(),
  ]);

  if (state.state !== "open") redirect(personPath(slug));

  return (
    <PersonProfile person={state.person} pageSettings={pageSettings} sections={sections} tagLinks={tagLinks} />
  );
}
