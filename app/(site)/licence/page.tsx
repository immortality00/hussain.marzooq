import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/PageHeader";
import { TextSection } from "@/components/shared/TextSection";
import { LICENCE_CLAUSES, LICENCE_NAME, LICENCE_PATH, LICENCE_PREAMBLE } from "@/lib/nft/licences";
import { buildPublicMetadata } from "@/lib/seo/page-metadata";

// The licence his NFTs carry, word for word, where the usage terms inside his photos link to.

export const revalidate = 86400;

export const metadata: Metadata = buildPublicMetadata({
  title: LICENCE_NAME,
  description: LICENCE_PREAMBLE[0]!,
  path: LICENCE_PATH,
});

export default function LicencePage() {
  return (
    <main className="section-shell pt-12 pb-12 sm:pt-16 sm:pb-16">
      <PageHeader title={LICENCE_NAME} />
      <div className="mt-6 max-w-prose space-y-4 text-base leading-7 text-muted-foreground">
        {LICENCE_PREAMBLE.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
      </div>

      <div className="mt-10 space-y-10">
        {LICENCE_CLAUSES.map(([title, body], index) => (
          <TextSection key={title} heading={`${index + 1}. ${title}`} body={body.split("\n")} />
        ))}
      </div>
    </main>
  );
}
