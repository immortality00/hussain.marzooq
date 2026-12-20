import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteFrame } from "@/components/site/SiteFrame";
import { SocialLinks } from "@/components/site/SocialLinks";
import { getFooterPageSettings } from "@/lib/server/page-settings";
import { getSocialItems } from "@/lib/server/social-links";
import { DISCIPLINES } from "@/lib/disciplines";

export async function PublicFrame({
  children,
  fullPageLoads,
}: {
  children: React.ReactNode;
  fullPageLoads?: boolean;
}) {
  const [pageSettings, socialItems] = await Promise.all([getFooterPageSettings(), getSocialItems()]);
  const active = new Set(pageSettings.filter((p) => p.isActive).map((p) => p.slug));
  const activeDisciplines = DISCIPLINES.filter((d) => active.has(d.slug)).map((d) => d.slug);
  return (
    <SiteFrame
      footer={<SiteFooter socialItems={socialItems} />}
      social={<SocialLinks items={socialItems} />}
      activeDisciplines={activeDisciplines}
      fullPageLoads={fullPageLoads}
    >
      {children}
    </SiteFrame>
  );
}
