import { preconnect } from "react-dom";
import NftCollection from "@/components/nft/NftCollection";
import { StickyCta } from "@/components/site/StickyCta";
import { PageHeader } from "@/components/shared/PageHeader";
import { TitleBarFrame } from "@/components/shared/title-bar/TitleBarFrame";
import { NFT_POPUP_IMAGE_SIZES, preloadPopupImage } from "@/lib/client/preload-popup-image";
import { getPageSeo } from "@/lib/server/page-seo";
import { getPageSections } from "@/lib/server/page-sections";
import { getPublicNfts, type PublicNftItem } from "@/lib/server/public-nfts";
import { getTagLinks } from "@/lib/server/tag-pages";

/** The NFT page, and an artwork's own page (DL1): the same page with that artwork open. */
export async function NftListing({ openWork = null }: { openWork?: PublicNftItem | null }) {
  const [items, seo, sections, tagLinks] = await Promise.all([
    getPublicNfts(),
    getPageSeo("nft"),
    getPageSections("nft"),
    getTagLinks(),
  ]);
  // Interactive artworks play from an address of their own on the live site: reached now, one starts sooner when pressed.
  const played = items.find((item) => item.play?.startsWith("https://"))?.play;
  if (played) preconnect(new URL(played).origin);
  if (openWork && openWork.mediaType !== "video") preloadPopupImage(openWork.mediaUrl, NFT_POPUP_IMAGE_SIZES);

  return (
    <>
      <TitleBarFrame title={seo.headerTitle}>
        <main className="section-shell py-12 sm:py-16">
          <PageHeader
            title={seo.headerTitle}
            description={seo.headerDescription}
            className="max-w-3xl"
          />

          <NftCollection
            items={items}
            tagLinks={tagLinks}
            openWork={openWork}
            page={openWork ? { path: "/nft", title: seo.title } : null}
          />
        </main>
      </TitleBarFrame>

      <StickyCta
        title={sections.stickyCta.title}
        description={sections.stickyCta.description}
        buttonLabel={sections.stickyCta.buttonLabel}
      />
    </>
  );
}
